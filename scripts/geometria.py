"""Serialização poligonal sem degenerar anéis ou alterar substancialmente a área."""
from shapely.geometry import mapping, shape
from shapely.validation import make_valid
from shapely.ops import unary_union
from seguranca import BaseInsegura

def poligonal(g):
    if not g.is_valid:
        g = make_valid(g)
    def partes(x):
        if x.geom_type == "Polygon":
            return [x] if x.area > 0 else []
        if hasattr(x, "geoms"):
            return [p for y in x.geoms for p in partes(y)]
        return []
    ps = partes(g)
    if not ps:
        raise BaseInsegura("Geometria sem área poligonal válida")
    g = unary_union(ps) if len(ps)>1 else ps[0]
    if g.is_empty or not g.is_valid or g.area<=0 or g.geom_type not in ("Polygon","MultiPolygon"):
        raise BaseInsegura("Geometria sem área poligonal válida")
    return g

def _topologia(g):
    return sorted(len(p.interiors) for p in (g.geoms if g.geom_type=="MultiPolygon" else [g]))

def _round(c, n):
    if isinstance(c[0], (int,float)):
        return [round(c[0],n),round(c[1],n)]
    return [_round(x,n) for x in c]

def serializar(g, tol):
    g = poligonal(g)
    s = g.simplify(tol,preserve_topology=True)
    topo = _topologia(g)
    # A área da diferença simétrica mede deslocamentos, além da área total.
    # Se a simplificação ou arredondamento não respeitarem a geometria,
    # aumenta-se a precisão; o último recurso é a geometria integral.
    for fonte in (s,g):
        m = mapping(fonte)
        for n in (4,5,6,7,8,9):
            d={"type":m["type"],"coordinates":_round(m["coordinates"],n)}
            q=shape(d)
            if q.is_empty or not q.is_valid or q.area<=0 or _topologia(q)!=topo:
                continue
            if g.symmetric_difference(q).area <= .01*g.area:
                return d
    return mapping(g)
