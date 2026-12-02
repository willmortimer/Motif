//! Kurbo-backed path measurements for `motif-svg measure`.

use crate::protocol::{ExtremaOut, MeasureOut};
use kurbo::{
    BezPath, ParamCurve, ParamCurveNearest, PathEl, Point, Shape, DEFAULT_ACCURACY, flatten,
};

/// Parse an SVG path `d` string and compute length, optional nearest point, extrema, and flatten.
pub fn measure_path_d(
    d: &str,
    query: Option<(f64, f64)>,
    tolerance: f64,
) -> Result<MeasureOut, String> {
    let path = BezPath::from_svg(d.trim()).map_err(|e| format!("parse path d: {e}"))?;
    Ok(measure_bezpath(&path, query, tolerance))
}

/// Measure a parsed [`BezPath`].
pub fn measure_bezpath(
    path: &BezPath,
    query: Option<(f64, f64)>,
    tolerance: f64,
) -> MeasureOut {
    let length = path.perimeter(DEFAULT_ACCURACY);
    let nearest_point = query.and_then(|(x, y)| nearest_on_path(path, Point::new(x, y)));
    let bbox = path.bounding_box();
    let extrema = ExtremaOut {
        min_x: bbox.min_x(),
        max_x: bbox.max_x(),
        min_y: bbox.min_y(),
        max_y: bbox.max_y(),
    };
    let flattened = flatten_polyline(path, tolerance);

    MeasureOut {
        ok: true,
        length,
        nearest_point,
        extrema,
        flattened,
    }
}

fn nearest_on_path(path: &BezPath, p: Point) -> Option<[f64; 2]> {
    let mut best: Option<(Point, f64)> = None;
    for seg in path.segments() {
        let nearest = seg.nearest(p, DEFAULT_ACCURACY);
        if best
            .map(|(_, best_d)| nearest.distance_sq < best_d)
            .unwrap_or(true)
        {
            best = Some((seg.eval(nearest.t), nearest.distance_sq));
        }
    }
    best.map(|(pt, _)| [pt.x, pt.y])
}

fn flatten_polyline(path: &BezPath, tolerance: f64) -> Vec<[f64; 2]> {
    let mut points = Vec::new();
    let mut subpath_start: Option<[f64; 2]> = None;
    flatten(path.elements().iter().copied(), tolerance, |el| match el {
        PathEl::MoveTo(p) => {
            let pt = [p.x, p.y];
            subpath_start = Some(pt);
            points.push(pt);
        }
        PathEl::LineTo(p) => points.push([p.x, p.y]),
        PathEl::ClosePath => {
            if let Some(start) = subpath_start {
                if points.last().copied() != Some(start) {
                    points.push(start);
                }
            }
            subpath_start = None;
        }
        // flatten() only emits MoveTo / LineTo / ClosePath.
        PathEl::QuadTo(_, _) | PathEl::CurveTo(_, _, _) => {}
    });
    points
}

/// Read path `d` from `--d` or stdin (trimmed). Empty input is an error.
pub fn read_path_d(d_arg: Option<String>) -> Result<String, String> {
    let raw = match d_arg {
        Some(s) => s,
        None => {
            use std::io::Read;
            let mut buf = String::new();
            std::io::stdin()
                .read_to_string(&mut buf)
                .map_err(|e| format!("read stdin: {e}"))?;
            buf
        }
    };
    let trimmed = raw.trim().to_string();
    if trimmed.is_empty() {
        return Err("path d is empty (pass --d or pipe an SVG path d on stdin)".into());
    }
    Ok(trimmed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unit_line_length_extrema_and_nearest() {
        // Unit segment from (0,0) to (1,0).
        let out = measure_path_d("M0 0 L1 0", Some((0.5, 1.0)), 0.5).expect("measure");
        assert!(out.ok);
        assert!((out.length - 1.0).abs() < 1e-9, "length {}", out.length);
        assert_eq!(out.extrema.min_x, 0.0);
        assert_eq!(out.extrema.max_x, 1.0);
        assert_eq!(out.extrema.min_y, 0.0);
        assert_eq!(out.extrema.max_y, 0.0);
        let np = out.nearest_point.expect("nearest");
        assert!((np[0] - 0.5).abs() < 1e-9 && np[1].abs() < 1e-9, "nearest {np:?}");
        assert!(
            out.flattened.len() >= 2,
            "expected polyline endpoints, got {:?}",
            out.flattened
        );
        assert!((out.flattened[0][0] - 0.0).abs() < 1e-9);
        assert!((out.flattened.last().unwrap()[0] - 1.0).abs() < 1e-9);
    }

    #[test]
    fn simple_cubic_reports_length_extrema_and_flatten() {
        // Cubic from (0,0) to (1,0) with control points above/below — length > chord.
        let out = measure_path_d("M0 0 C0 1 1 1 1 0", None, 0.5).expect("measure");
        assert!(out.ok);
        assert!(out.nearest_point.is_none());
        assert!(
            out.length > 1.0,
            "cubic arc length should exceed chord; got {}",
            out.length
        );
        assert_eq!(out.extrema.min_x, 0.0);
        assert_eq!(out.extrema.max_x, 1.0);
        assert!(out.extrema.min_y >= -1e-9);
        assert!(out.extrema.max_y > 0.0);
        assert!(
            out.flattened.len() >= 2,
            "expected flattened samples, got {:?}",
            out.flattened
        );
        let first = out.flattened[0];
        let last = *out.flattened.last().unwrap();
        assert!((first[0] - 0.0).abs() < 1e-6 && first[1].abs() < 1e-6);
        assert!((last[0] - 1.0).abs() < 1e-6 && last[1].abs() < 1e-6);
    }
}
