//! Resolved-geometry extraction from a usvg tree (root SVG user space).

use crate::protocol::{BoundsRect, ResolvedNode, ResolvedOut, RESVG_VERSION};
use usvg::tiny_skia_path::{self, PathSegment};
use usvg::{Node, Tree};

type Point = [f64; 2];

/// Build the `motif-svg resolved` success payload for a parsed tree.
pub fn resolve_geometry(tree: &Tree, view_box: [f64; 4]) -> ResolvedOut {
    let ink = tree.root().abs_layer_bounding_box();
    let ink_bounds = ink.map(|b| BoundsRect {
        x: b.x() as f64,
        y: b.y() as f64,
        width: b.width() as f64,
        height: b.height() as f64,
    });

    let nodes = if ink_bounds.is_some() {
        collect_nodes(tree.root())
    } else {
        Vec::new()
    };

    ResolvedOut {
        ok: true,
        name: "motif-svg",
        resvg: RESVG_VERSION,
        view_box,
        ink_bounds,
        nodes,
    }
}

fn collect_nodes(group: &usvg::Group) -> Vec<ResolvedNode> {
    let mut out = Vec::new();
    for node in group.children() {
        match node {
            Node::Path(path) => {
                if let Some(resolved) = resolve_path_node(path) {
                    out.push(resolved);
                }
            }
            Node::Group(g) => out.extend(collect_nodes(g)),
            Node::Image(_) | Node::Text(_) => {}
        }
        node.subroots(|sub| {
            out.extend(collect_nodes(sub));
        });
    }
    out
}

fn resolve_path_node(path: &usvg::Path) -> Option<ResolvedNode> {
    if !path.is_visible() {
        return None;
    }
    if path.fill().is_none() && path.stroke().is_none() {
        return None;
    }

    let abs = path.data().clone().transform(path.abs_transform())?;
    let (anchors, extrema) = anchors_and_extrema(&abs);
    let bounds = path.abs_bounding_box().or_else(|| path.abs_stroke_bounding_box())?;

    let id = path.id();
    let id = if id.is_empty() {
        None
    } else {
        Some(id.to_string())
    };

    Some(ResolvedNode {
        id,
        tag: "path".to_string(),
        anchors,
        extrema,
        bounds: BoundsRect {
            x: bounds.x() as f64,
            y: bounds.y() as f64,
            width: bounds.width() as f64,
            height: bounds.height() as f64,
        },
    })
}

fn anchors_and_extrema(path: &tiny_skia_path::Path) -> (Vec<Point>, Vec<Point>) {
    let mut anchors: Vec<Point> = Vec::new();
    let mut extrema: Vec<Point> = Vec::new();
    let mut cursor: Option<Point> = None;

    for seg in path.segments() {
        match seg {
            PathSegment::MoveTo(p) => {
                let pt = point(p);
                anchors.push(pt);
                cursor = Some(pt);
            }
            PathSegment::LineTo(p) => {
                let pt = point(p);
                anchors.push(pt);
                cursor = Some(pt);
            }
            PathSegment::QuadTo(c, p) => {
                let end = point(p);
                if let Some(start) = cursor {
                    extrema.extend(quadratic_extrema(start, point(c), end));
                }
                anchors.push(end);
                cursor = Some(end);
            }
            PathSegment::CubicTo(c1, c2, p) => {
                let end = point(p);
                if let Some(start) = cursor {
                    extrema.extend(cubic_extrema(start, point(c1), point(c2), end));
                }
                anchors.push(end);
                cursor = Some(end);
            }
            PathSegment::Close => {}
        }
    }

    (anchors, extrema)
}

fn point(p: tiny_skia_path::Point) -> Point {
    [p.x as f64, p.y as f64]
}

fn lerp(a: Point, b: Point, t: f64) -> Point {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

fn quad_at(p0: Point, p1: Point, p2: Point, t: f64) -> Point {
    lerp(lerp(p0, p1, t), lerp(p1, p2, t), t)
}

fn cubic_at(p0: Point, p1: Point, p2: Point, p3: Point, t: f64) -> Point {
    let a = lerp(p0, p1, t);
    let b = lerp(p1, p2, t);
    let c = lerp(p2, p3, t);
    lerp(lerp(a, b, t), lerp(b, c, t), t)
}

fn quad_roots(a: f64, b: f64, c: f64) -> Vec<f64> {
    let mut roots = Vec::new();
    let push = |t: f64, roots: &mut Vec<f64>| {
        if t > 0.0 && t < 1.0 && t.is_finite() {
            roots.push(t);
        }
    };
    if a.abs() < 1e-14 {
        if b.abs() > 1e-14 {
            push(-c / b, &mut roots);
        }
        return roots;
    }
    let disc = b * b - 4.0 * a * c;
    if disc < 0.0 {
        return roots;
    }
    let s = disc.sqrt();
    push((-b - s) / (2.0 * a), &mut roots);
    push((-b + s) / (2.0 * a), &mut roots);
    roots
}

fn quadratic_extrema(p0: Point, p1: Point, p2: Point) -> Vec<Point> {
    let mut pts = Vec::new();
    for axis in 0..2 {
        let a = p0[axis] - 2.0 * p1[axis] + p2[axis];
        let b = p1[axis] - p0[axis];
        if a.abs() > 1e-14 {
            let t = -b / a;
            if t > 0.0 && t < 1.0 {
                pts.push(quad_at(p0, p1, p2, t));
            }
        }
    }
    pts
}

fn cubic_extrema(p0: Point, p1: Point, p2: Point, p3: Point) -> Vec<Point> {
    let mut pts = Vec::new();
    for axis in 0..2 {
        let a0 = p0[axis];
        let a1 = p1[axis];
        let a2 = p2[axis];
        let a3 = p3[axis];
        let a = -a0 + 3.0 * a1 - 3.0 * a2 + a3;
        let b = 2.0 * a0 - 4.0 * a1 + 2.0 * a2;
        let c = -a0 + a1;
        for t in quad_roots(a, b, c) {
            pts.push(cubic_at(p0, p1, p2, p3, t));
        }
    }
    pts
}
