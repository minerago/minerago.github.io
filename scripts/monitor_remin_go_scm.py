#!/usr/bin/env python3
"""Validação cruzada GO: Cadastro Mineiro (SCM) + SIGMINE.

SCM confirma situação, fase, substâncias e vínculos vigentes; SIGMINE confirma
presença geográfica, titular representado, fase, município e material do recorte.
Só publica concordâncias. Divergências não substituem a última informação.
Pessoas físicas são anonimizadas; arquivos brutos e chaves pessoais não são publicados.
"""
import argparse
import collections
import codecs
import csv
import datetime as dt
import email.utils
import hashlib
import io
import json
import os
import re
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from zoneinfo import ZoneInfo
from monitor_remin_go import (carregar, norm, categoria, FASES, CATEGORIAS,
    SOURCE, SCM, csv_bytes, OUT, JSON_NAME, CSV_ATUAL, CSV_HIST)

TZ = ZoneInfo("America/Sao_Paulo")
SCHEMA = 2
FIELDS = {"titular":"Titular", "arrendatarios":"Arrendatário vigente", "municipios":"Municípios",
          "substancia":"Substâncias do recorte", "fase":"Fase", "situacao_recorte":"Situação cadastral"}
MIN_ROWS = {"Processo":100000,"ProcessoMunicipio":100000,"ProcessoPessoa":100000,
            "ProcessoSubstancia":100000,"Pessoa":100000,"Municipio":5000,"Substancia":100,"FaseProcesso":15}

def bad_encoding(v):
    return any(0xDC80 <= ord(ch) <= 0xDCFF for ch in str(v or ""))

def key(v):
    return re.sub(r"[^A-Z0-9]", "", norm(v))

def phase(v):
    n=norm(v)
    return {"LICENCIAMENTO MINERAL":"LICENCIAMENTO","PERMISSAO DE LAVRA GARIMPEIRA":"LAVRA GARIMPEIRA"}.get(n,n)

def in_lavra(v):
    return phase(v) in FASES

def dt_field(s):
    s=(s or "").strip()
    return dt.date.fromisoformat(s[:10]) if s else None

def vigente(row, date, arr=False):
    """Datas do próprio cadastro, não da execução; ambiguidade não é vigência."""
    try:
        start=dt_field(row["DTInicioVigencia"]); end=dt_field(row["DTFimVigencia"])
    except ValueError:
        return False,True
    if start and start>date or end and end<date:
        return False, False
    if not start or end==date:
        return False, True
    if arr:
        try: prazo=dt_field(row["DTPrazoArrendamento"])
        except ValueError: return False,True
        if prazo and prazo<date:
            return False, False
        if not prazo and not end or prazo==date:
            return False, True
    if row.get("IDMotivoEncerramentoSubstancia","").strip() and not end:
        return False, True
    return True,False

def read_rows(z, table, fields, mins=MIN_ROWS):
    name=table+".txt"
    with z.open(name) as f:
        # Testa vários registros inteiros, sem cortar uma sequência UTF-8 ao meio.
        sample=f.read(2_000_000)
    try:
        codecs.getincrementaldecoder("utf-8-sig")().decode(sample, final=False); enc="utf-8-sig"
    except UnicodeDecodeError:
        enc="cp1252"
    n=0
    with z.open(name) as b, io.TextIOWrapper(b, encoding=enc, newline="", errors="surrogateescape") as f:
        r=csv.DictReader(f,delimiter=";")
        if not set(fields)<=set(r.fieldnames or []):
            raise ValueError("Esquema SCM alterado: "+table)
        for row in r:
            if None in row or any(row.get(k) is None for k in fields):
                raise ValueError("Linha SCM incompleta: "+table)
            if any(bad_encoding(row[k]) for k in fields if not (table=="Pessoa" and k=="NMPessoa")):
                raise ValueError("Codificação inválida em campo essencial: "+table)
            n+=1
            yield row
    if n<mins.get(table,1):
        raise ValueError("Tabela SCM incompleta: "+table)
    print("SCM",table,n,flush=True)

def lookup(z,table,ident,label,mins):
    out={}
    for row in read_rows(z,table,[ident,label],mins):
        if row[ident] in out:
            raise ValueError("Identificador duplicado: "+table)
        out[row[ident]]=row[label]
    return out

def extract(z, date, sig_ids, prior_ids=(), mins=MIN_ROWS):
    muns={}
    for r in read_rows(z,"Municipio",["IDMunicipio","NMMunicipio","SGUF"],mins):
        if r["IDMunicipio"] in muns:
            raise ValueError("Município duplicado")
        muns[r["IDMunicipio"]]=(r["NMMunicipio"],r["SGUF"])
    subs=lookup(z,"Substancia","IDSubstancia","NMSubstancia",mins)
    fases=lookup(z,"FaseProcesso","IDFaseProcesso","DSFaseProcesso",mins)
    for code,label in {"4":"CONCESSAO DE LAVRA","6":"LAVRA GARIMPEIRA","7":"LICENCIAMENTO","9":"MANIFESTO DE MINA","12":"REGISTRO DE EXTRACAO"}.items():
        if phase(fases.get(code))!=label:
            raise ValueError("Domínio de fase SCM alterado")
    rel=lookup(z,"TipoRelacao","IDTipoRelacao","DSTipoRelacao",mins)
    if not norm(rel.get("1")).startswith("TITULAR") or norm(rel.get("2"))!="ARRENDATARIO":
        raise ValueError("Domínio de vínculos SCM alterado")
    # Todos os municípios de GO, inclusive processos não representados no SIGMINE.
    # Primeiro identifica os IDs de Goiás; segunda leitura conserva os municípios dos
    # processos monitorados que eventualmente passaram a outra UF.
    goids=set()
    for r in read_rows(z,"ProcessoMunicipio",["DSProcesso","IDMunicipio"],mins):
        mu=muns.get(r["IDMunicipio"])
        if mu and mu[1]=="GO":
            goids.add(r["DSProcesso"])
    interested=goids|set(sig_ids)|set(prior_ids)
    out={}
    for r in read_rows(z,"Processo",["DSProcesso","BTAtivo","IDFaseProcesso"],mins):
        pid=r["DSProcesso"]
        if pid not in interested: continue
        if pid in out:
            raise ValueError("Processo SCM duplicado")
        active=r["BTAtivo"].strip()
        if active not in ("S","N"):
            active="?"
        out[pid]={"processo":pid,"ativo":active,"fase":fases.get(r["IDFaseProcesso"],""),
                  "municipios":set(),"outras_ufs":set(),"substancias":set(),"links":set(),"incerto":False}
    for r in read_rows(z,"ProcessoMunicipio",["DSProcesso","IDMunicipio"],mins):
        p=out.get(r["DSProcesso"])
        if not p: continue
        mu=muns.get(r["IDMunicipio"])
        if not mu: p["incerto"]=True
        elif mu[1]=="GO":p["municipios"].add(mu[0])
        else:p["outras_ufs"].add(mu[1])
    for r in read_rows(z,"ProcessoSubstancia",["DSProcesso","IDSubstancia","IDMotivoEncerramentoSubstancia","DTInicioVigencia","DTFimVigencia"],mins):
        p=out.get(r["DSProcesso"])
        if not p: continue
        name=subs.get(r["IDSubstancia"])
        ok,unc=vigente(r,date)
        if not name or unc: p["incerto"]=True
        if ok and name:p["substancias"].add(name)
    # Relações vigentes: apenas titular/requerente e arrendatário, nunca resp. técnico.
    people=set()
    for r in read_rows(z,"ProcessoPessoa",["DSProcesso","IDPessoa","IDTipoRelacao","DTPrazoArrendamento","DTInicioVigencia","DTFimVigencia"],mins):
        p=out.get(r["DSProcesso"]); role=r["IDTipoRelacao"]
        if not p or role not in ("1","2"):continue
        ok,unc=vigente(r,date,arr=role=="2")
        if unc:p["incerto"]=True
        if ok:
            p["links"].add((r["IDPessoa"],role))
            people.add(r["IDPessoa"])
    names={}
    for r in read_rows(z,"Pessoa",["IDPessoa","TPPessoa","NMPessoa"],mins):
        if r["IDPessoa"] not in people:continue
        if r["IDPessoa"] in names:raise ValueError("Pessoa SCM duplicada")
        names[r["IDPessoa"]]=(r["TPPessoa"],r["NMPessoa"].strip())
    for p in out.values():
        links=[]
        for ident,role in p.pop("links"):
            if ident not in names:
                p["incerto"]=True
                continue
            tp,name=names[ident]
            if not name or bad_encoding(name) or tp not in ("J","F"):
                p["incerto"]=True
                continue
            # Nomes e IDs de pessoas físicas ficam apenas em memória para conferir.
            # A exibição não carrega nome ou identificador individual, inclusive MEI.
            shown=name if tp=="J" and not re.match(r"^\d{2}\.?\d{3}\.?\d{3}",name) else "Pessoa física"
            shown=re.sub(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b","[omitido]",shown)
            links.append((role,name,shown))
        p["vinculos"]=links
        p["municipios"]=sorted(p["municipios"],key=key)
        p["substancias"]=sorted(p["substancias"],key=key)
        p["outras_ufs"]=sorted(p["outras_ufs"])
    if len(goids)<1000 and mins.get("Processo",0)>=100000:
        raise ValueError("Municípios/processos de GO insuficientes")
    print("Processos SCM vinculados a GO:",len(goids),flush=True)
    return out

def cats(p):
    return {categoria(s) for s in p.get("substancias",[]) if categoria(s)}

def candidate(p):
    return bool(p and p["ativo"]=="S" and in_lavra(p["fase"]) and p["municipios"] and cats(p))

def decide(pid,s,c):
    """Retorna confirmada, excluida (evidência positiva) ou pendente.
    Uma ausência isolada, uma vigência dúbia ou um registro incompleto nunca é saída.
    """
    if not c:return "pendente",None,"Ausente no SCM"
    if c["ativo"] not in ("S","N"):return "pendente",None,"Situação SCM não reconhecida"
    if c["ativo"]=="N":
        if s and (s["elegivel"] or s["incerto"]):return "pendente",None,"SCM inativo, SIGMINE não concorda"
        return "excluida",{"processo":pid,"fase":c["fase"],"situacao_recorte":"Inativo no SCM; sem lavra elegível no SIGMINE"},"Inativação confirmada"
    if c["incerto"] or not c["fase"]:
        return "pendente",None,"SCM incompleto/vigência duvidosa"
    # Fora da localização: SCM informa outra UF e SIGMINE/GO não contém o processo.
    if not c["municipios"] and c["outras_ufs"] and not s:
        return "excluida",{"processo":pid,"fase":c["fase"],"situacao_recorte":"Fora de Goiás nas duas fontes"},"Fora de Goiás"
    if not s:return "pendente",None,"Ausente no SIGMINE — não comprova inativação"
    if s["incerto"] or phase(s["fase"])!=phase(c["fase"]):
        return "pendente",None,"Fase divergente / SIGMINE incompleto"
    if not c["municipios"] or {key(x) for x in s["municipios"]}!={key(x) for x in c["municipios"]}:
        return "pendente",None,"Municípios divergentes"
    links=c["vinculos"]
    if not links or not any(r=="1" for r,_,_ in links):
        return "pendente",None,"Vínculo vigente não confirmado"
    if not any(key(raw)==key(s["titular"]) for _,raw,_ in links):
        return "pendente",None,"Titular/arrendatário divergente"
    sc=cats(c)
    sg={s["categoria"]} if s["categoria"] else set()
    if not c["substancias"] or sc!=sg or (not sc and key(s["substancia"]) not in {key(x) for x in c["substancias"]}):
        return "pendente",None,"Substâncias divergentes ou múltiplas categorias SCM"
    if len(sc)>1:
        return "pendente",None,"Múltiplas substâncias alvo sem confirmação SIGMINE"
    if not candidate(c) and not s["elegivel"]:
        return "excluida",{"processo":pid,"fase":c["fase"],"situacao_recorte":"Fora do recorte em ambas as fontes"},"Fase/substância fora do recorte"
    if not candidate(c) or not s["elegivel"]:return "pendente",None,"Enquadramento divergente"
    # Uma categoria pode agrupar variantes. Exibe somente denominações do SCM
    # compatíveis com a categoria confirmada no SIGMINE.
    cat=next(iter(sc))
    targets=[x for x in c["substancias"] if categoria(x)==cat]
    # As duas fontes precisam trazer a mesma categoria, e o material exato do
    # SIGMINE deve constar no SCM (alias minério de cobre/cobre é equivalente).
    def substance_key(s):
        s=norm(s)
        s=re.sub(r"\s+(?:P/ BRITA|PARA BRITA)$","",s)
        return {"MICA XISTO":"MICAXISTO","MINERIO DE COBRE":"COBRE"}.get(s,s)
    if {substance_key(x) for x in targets} != {substance_key(s["substancia"])}:
        return "pendente",None,"Variante mineral divergente"
    holders=sorted({shown for role,_,shown in links if role=="1"},key=key)
    lessees=sorted({shown for role,_,shown in links if role=="2"},key=key)
    matching=sorted({shown for _,raw,shown in links if key(raw)==key(s["titular"])},key=key)
    return "confirmada",{"processo":pid,"titular":" | ".join(holders),"arrendatarios":lessees,
          "titular_sigmine":" | ".join(matching),"municipios":c["municipios"],"substancia":" | ".join(targets),
          "categoria":cat,"fase":c["fase"],"situacao_recorte":"Ativo no SCM · em fase de lavra",
          "elegivel":True,"incerto":False,"confirmacao":"SCM + SIGMINE"},""

def canon(v):
    if isinstance(v,list):return sorted(key(x) for x in v)
    return key(v)

def change(a,b):
    return [label for field,label in FIELDS.items() if canon((a or {}).get(field))!=canon((b or {}).get(field))]

def merge(sig,scm,prior,meta,scm_meta,commit):
    old= {r["processo"]:r for r in prior.get("processos",[])} if prior.get("schema")==SCHEMA and prior.get("validacao",{}).get("status")=="confirmada" else {}
    baseline=not (prior.get("schema")==SCHEMA and prior.get("validacao",{}).get("status")=="confirmada")
    if not baseline:
        if meta["data"]<prior["base_atual"]["data"] or scm_meta["data"]<prior["validacao"]["scm"]["data"]:
            raise ValueError("Fonte mais antiga que última publicação")
    ids={p for p,r in sig.items() if r["elegivel"]}|{p for p,r in scm.items() if candidate(r)}|set(old)
    confirmed={};pending=collections.Counter();events=[];exits=0
    for pid in sorted(ids):
        status,b,reason=decide(pid,sig.get(pid),scm.get(pid));a=old.get(pid)
        if status=="pendente":
            pending[reason]+=1
            if a:
                confirmed[pid]={**a,"pendente_revalidacao":True}
            continue
        if status=="confirmada":
            b["confirmado_em"]=meta["data"]
            b["pendente_revalidacao"]=False
            confirmed[pid]=b
        if not baseline:
            if a and status=="excluida":
                exits+=1
                events.append({"processo":pid,"tipo":"Exclusão confirmada do recorte","campos":change(a,b),
                               "antes":a,"depois":b,"motivo":reason})
            elif status=="confirmada" and not a:
                events.append({"processo":pid,"tipo":"Entrada confirmada no monitor","campos":list(FIELDS.values()),"antes":None,"depois":b,
                               "motivo":"Primeira confirmação neste monitor; não significa nova lavra"})
            elif a and status=="confirmada" and change(a,b):
                events.append({"processo":pid,"tipo":"Alteração cadastral confirmada","campos":change(a,b),"antes":a,"depois":b,"motivo":""})
    checked=sum(not x.get("pendente_revalidacao") for x in confirmed.values())
    # Ausências em massa não são publicadas; na migração exige concordância substancial.
    denominator=len(ids)
    print("Diagnóstico da concordância:",checked,"confirmados de",denominator,"candidatos;",dict(pending),flush=True)
    if checked<100 or checked<denominator*.45:
        raise ValueError(f"Cobertura cruzada insuficiente: {checked}/{denominator}; manter publicação anterior")
    if old and (exits>max(10,len(old)*.10) or sum(x.get("pendente_revalidacao",False) for x in confirmed.values())>len(old)*.35):
        raise ValueError("Variação anormal de saídas/pendências; manter versão anterior")
    history=[] if baseline else prior["mudancas"].copy()
    seen={r["id"] for r in history}
    for e in events:
        e["base_anterior"]=(e["antes"] or {}).get("confirmado_em") or prior["base_atual"]["data"]
        e["base_atual"]=meta["data"]
        e["id"]=hashlib.sha256(json.dumps([meta["assinatura"],scm_meta["sha256"],e["processo"],e["tipo"]],sort_keys=True).encode()).hexdigest()[:24]
        if e["id"] not in seen:history.append(e);seen.add(e["id"])
    return {"schema":SCHEMA,"fonte":"ANM: Cadastro Mineiro (SCM) + SIGMINE",
            "download":SOURCE,"confirmacao_scm":SCM,"base_anterior":meta if baseline else prior["base_atual"],
            "base_atual":meta,"commit_fonte":commit,"inicio_monitoramento":meta["data"] if baseline else prior["inicio_monitoramento"],
            "validacao":{"status":"confirmada","scm":scm_meta,"sigmine":meta,"candidatos":denominator,
                         "confirmados_nesta_base":checked,"pendencias":sum(pending.values()),"motivos_pendencia":dict(pending),
                         "retidos":sum(x.get("pendente_revalidacao",False) for x in confirmed.values()),
                         "baseline":baseline},
            "total":len(confirmed),"processos":list(confirmed.values()),"mudancas":history,"categorias":list(CATEGORIAS)}

def write(out,doc):
    def row(r):
        return [r.get(k) for k in FIELDS] if r else [None]*len(FIELDS)
    files={JSON_NAME:json.dumps(doc,ensure_ascii=False,separators=(",",":")).encode(),
          CSV_ATUAL:csv_bytes(["Processo",*FIELDS.values(),"Categoria","Última confirmação","Revalidação pendente","SCM","SIGMINE"],
             ([r["processo"],*row(r),r["categoria"],r["confirmado_em"],"Sim" if r["pendente_revalidacao"] else "Não",SCM,SOURCE] for r in doc["processos"])),
          CSV_HIST:csv_bytes(["Base anterior","Base atual","Processo","Tipo","Campos alterados",
                             *("Antes: "+x for x in FIELDS.values()),*("Depois: "+x for x in FIELDS.values()),"Motivo","SCM","SIGMINE"],
             ([e["base_anterior"],e["base_atual"],e["processo"],e["tipo"],e["campos"],*row(e["antes"]),*row(e["depois"]),e["motivo"],SCM,SOURCE] for e in doc["mudancas"]))}
    for name,data in files.items():
        tmp=out/(name+".tmp");tmp.write_bytes(data);tmp.replace(out/name)

def download(path):
    req=urllib.request.Request(SCM,headers={"User-Agent":"Mozilla/5.0 UnificaGeo","Accept-Encoding":"identity"})
    with urllib.request.urlopen(req,timeout=300) as response, path.open("wb") as f:
        if response.geturl()!=SCM or response.status!=200:raise ValueError("Origem SCM inesperada")
        size=response.headers.get("Content-Length")
        lm=response.headers.get("Last-Modified")
        if not lm:raise ValueError("Data oficial SCM ausente")
        date=email.utils.parsedate_to_datetime(lm).astimezone(TZ).date()
        shutil.copyfileobj(response,f,1024*1024)
    if path.stat().st_size<50_000_000 or (size and path.stat().st_size!=int(size)):
        raise ValueError("ZIP SCM incompleto")
    with path.open("rb") as f:
        sha=hashlib.file_digest(f,"sha256").hexdigest()
    return {"data":date.isoformat(),"last_modified":lm,"sha256":sha,"bytes":path.stat().st_size,"url":SCM}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--atual",default=str(OUT/"processos.json"))
    p.add_argument("--commit-fonte",required=True)
    a=p.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}",a.commit_fonte):raise ValueError("Commit de fonte inválido")
    meta,sig=carregar(a.atual)
    prior=json.loads((OUT/JSON_NAME).read_text(encoding="utf-8")) if (OUT/JSON_NAME).exists() else {}
    with tempfile.TemporaryDirectory() as directory:
        archive=Path(directory)/"scm.zip"
        sm=download(archive)
        print("Datas oficiais SIGMINE",meta["data"],"SCM",sm["data"],flush=True)
        if meta["data"]!=sm["data"]:
            raise ValueError("Datas oficiais diferem: aguardar bases sincronizadas, não publicar mudanças")
        with zipfile.ZipFile(archive) as z:
            c=extract(z,dt.date.fromisoformat(sm["data"]),sig.keys(),[r["processo"] for r in prior.get("processos",[])])
    doc=merge(sig,c,prior,meta,sm,a.commit_fonte)
    print("Validação cruzada",json.dumps(doc["validacao"],ensure_ascii=False),flush=True)
    # Evita publicar a mesma base repetidamente.
    if prior.get("schema")==SCHEMA and prior.get("validacao",{}).get("scm",{}).get("sha256")==sm["sha256"] and prior["base_atual"]["assinatura"]==meta["assinatura"] and prior["base_atual"]["data"]==meta["data"]:
        print("As duas bases já foram conferidas; nenhuma nova publicação",flush=True);return
    write(OUT,doc)

if __name__=="__main__":
    main()
