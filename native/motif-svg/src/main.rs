//! motif-svg — native Motif SVG worker (inspect / resolve / resolved / bounds / render / geometry / batch / measure).

mod measure;
mod protocol;
mod render;
mod resolved;

use clap::{Parser, Subcommand};
use protocol::{
    fail, ok_true, print_json, BatchItemOut, BatchJobs, BatchOut, BoundsOut, GeometryOut,
    InspectOut, RenderOut, VersionOut, RESVG_VERSION,
};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

#[derive(Parser, Debug)]
#[command(name = "motif-svg", about = "Native Motif SVG worker")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand, Debug)]
enum Commands {
    /// Print worker name and resvg version as JSON.
    Version,
    /// Inspect SVG size, viewBox, node count, and external href flags.
    Inspect {
        /// Path to an SVG or SVGZ file.
        file: PathBuf,
    },
    /// Parsed/resolved-tree check via usvg.
    Resolve {
        file: PathBuf,
    },
    /// Emit resolved geometry (anchors, extrema, ink bounds) in root SVG user space.
    Resolved {
        #[arg(long)]
        file: PathBuf,
    },
    /// Report tree size or layer bounding box.
    Bounds {
        file: PathBuf,
    },
    /// Rasterize SVG into an exact width×height PNG.
    Render {
        file: PathBuf,
        #[arg(long)]
        width: u32,
        #[arg(long)]
        height: u32,
        #[arg(long)]
        output: PathBuf,
    },
    /// Path-like node count (geometry stand-in).
    Geometry {
        file: PathBuf,
    },
    /// Rasterize many SVGs in one process from a jobs JSON file.
    Batch {
        #[arg(long)]
        jobs: PathBuf,
    },
    /// Measure one SVG path `d` (length, nearest point, extrema, flatten) via kurbo.
    Measure {
        /// SVG path `d` string. When omitted, read `d` from stdin.
        #[arg(long)]
        d: Option<String>,
        /// Query X for nearest-point (requires `--y`).
        #[arg(long)]
        x: Option<f64>,
        /// Query Y for nearest-point (requires `--x`).
        #[arg(long)]
        y: Option<f64>,
        /// Flattening tolerance (default 0.5).
        #[arg(long, default_value_t = 0.5)]
        tolerance: f64,
    },
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match cli.command {
        Commands::Version => print_json(&VersionOut {
            name: "motif-svg",
            resvg: RESVG_VERSION,
        }),
        Commands::Inspect { file } => cmd_inspect(&file),
        Commands::Resolve { file } => cmd_resolve(&file),
        Commands::Resolved { file } => cmd_resolved(&file),
        Commands::Bounds { file } => cmd_bounds(&file),
        Commands::Render {
            file,
            width,
            height,
            output,
        } => cmd_render(&file, width, height, &output),
        Commands::Geometry { file } => cmd_geometry(&file),
        Commands::Batch { jobs } => cmd_batch(&jobs),
        Commands::Measure {
            d,
            x,
            y,
            tolerance,
        } => cmd_measure(d, x, y, tolerance),
    }
}

fn cmd_inspect(file: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok((tree, text)) => {
            let size = tree.size();
            print_json(&InspectOut {
                width: size.width() as f64,
                height: size.height() as f64,
                view_box: render::parse_view_box(&text),
                nodes: render::count_nodes(&tree),
                has_external_refs: render::has_external_refs(&text),
            })
        }
        Err(e) => fail(e),
    }
}

fn cmd_resolve(file: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok(_) => ok_true(),
        Err(e) => fail(e),
    }
}

fn cmd_resolved(file: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok((tree, text)) => {
            let size = tree.size();
            let view_box = render::parse_view_box(&text).unwrap_or([
                0.0,
                0.0,
                size.width() as f64,
                size.height() as f64,
            ]);
            print_json(&resolved::resolve_geometry(&tree, view_box))
        }
        Err(e) => fail(e),
    }
}

fn cmd_bounds(file: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok((tree, _)) => {
            let (x, y, width, height) = render::tree_bounds(&tree);
            print_json(&BoundsOut {
                x,
                y,
                width,
                height,
            })
        }
        Err(e) => fail(e),
    }
}

fn cmd_render(file: &PathBuf, width: u32, height: u32, output: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok((tree, _)) => match render::render_png(&tree, width, height, output) {
            Ok(()) => print_json(&RenderOut {
                ok: true,
                width,
                height,
                output: output.display().to_string(),
            }),
            Err(e) => fail(e),
        },
        Err(e) => fail(e),
    }
}

fn cmd_geometry(file: &PathBuf) -> ExitCode {
    match render::load_tree(file) {
        Ok((tree, _)) => print_json(&GeometryOut {
            ok: true,
            nodes: render::count_path_nodes(&tree),
        }),
        Err(e) => fail(e),
    }
}

fn cmd_batch(jobs_path: &PathBuf) -> ExitCode {
    match load_and_run_batch(jobs_path) {
        Ok(out) => print_json(&out),
        Err(e) => fail(e),
    }
}

fn cmd_measure(
    d_arg: Option<String>,
    x: Option<f64>,
    y: Option<f64>,
    tolerance: f64,
) -> ExitCode {
    if tolerance <= 0.0 || !tolerance.is_finite() {
        return fail("tolerance must be a finite positive number");
    }
    let query = match (x, y) {
        (None, None) => None,
        (Some(x), Some(y)) => Some((x, y)),
        _ => return fail("nearest-point requires both --x and --y"),
    };
    match measure::read_path_d(d_arg).and_then(|d| measure::measure_path_d(&d, query, tolerance)) {
        Ok(out) => print_json(&out),
        Err(e) => fail(e),
    }
}

fn load_and_run_batch(jobs_path: &Path) -> Result<BatchOut, String> {
    let raw = std::fs::read_to_string(jobs_path)
        .map_err(|e| format!("read jobs {}: {e}", jobs_path.display()))?;
    let jobs: BatchJobs =
        serde_json::from_str(&raw).map_err(|e| format!("parse jobs {}: {e}", jobs_path.display()))?;
    execute_batch(&jobs)
}

/// Render every batch item in-process. Rejects active content the same way as `render`.
fn execute_batch(jobs: &BatchJobs) -> Result<BatchOut, String> {
    let mut items = Vec::with_capacity(jobs.items.len());
    for job in &jobs.items {
        let (tree, _) = render::load_tree(Path::new(&job.file))?;
        render::render_png(&tree, job.width, job.height, Path::new(&job.output))?;
        items.push(BatchItemOut {
            id: job.id.clone(),
            width: job.width,
            height: job.height,
            output: job.output.clone(),
        });
    }
    Ok(BatchOut {
        ok: true,
        name: "motif-svg",
        resvg: RESVG_VERSION,
        count: items.len(),
        items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use protocol::BatchJobItem;
    use std::fs;

    #[test]
    fn batch_of_two_svgs_reports_count_2_and_resvg_0_50_0() {
        let dir = std::env::temp_dir().join(format!(
            "motif-svg-batch-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("time")
                .as_nanos()
        ));
        fs::create_dir_all(&dir).expect("temp dir");

        let svg_a = dir.join("a.svg");
        let svg_b = dir.join("b.svg");
        let out_a = dir.join("a.png");
        let out_b = dir.join("b.png");

        fs::write(
            &svg_a,
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">
  <rect width="8" height="8" fill="#ff0000"/>
</svg>"##,
        )
        .expect("write a.svg");
        fs::write(
            &svg_b,
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8">
  <rect width="8" height="8" fill="#00ff00"/>
</svg>"##,
        )
        .expect("write b.svg");

        let jobs = BatchJobs {
            items: vec![
                BatchJobItem {
                    id: "a".to_string(),
                    file: svg_a.display().to_string(),
                    width: 8,
                    height: 8,
                    output: out_a.display().to_string(),
                },
                BatchJobItem {
                    id: "b".to_string(),
                    file: svg_b.display().to_string(),
                    width: 8,
                    height: 8,
                    output: out_b.display().to_string(),
                },
            ],
        };

        let out = execute_batch(&jobs).expect("batch");
        assert_eq!(out.ok, true);
        assert_eq!(out.name, "motif-svg");
        assert_eq!(out.resvg, "0.50.0");
        assert_eq!(out.count, 2);
        assert_eq!(out.items.len(), 2);
        assert_eq!(out.items[0].id, "a");
        assert_eq!(out.items[1].id, "b");
        assert!(out_a.is_file(), "expected {}", out_a.display());
        assert!(out_b.is_file(), "expected {}", out_b.display());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolved_translated_use_reports_origin_at_40_25() {
        // Visible rect lives at local (0,0); parent translate + <use> must resolve to (40,25).
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <defs>
    <rect id="cell" width="10" height="8" fill="#111"/>
  </defs>
  <g transform="translate(40 25)">
    <use href="#cell"/>
  </g>
</svg>"##;
        let tree = render::parse_svg_str(svg).expect("parse");
        let out = resolved::resolve_geometry(&tree, [0.0, 0.0, 200.0, 100.0]);
        assert_eq!(out.ok, true);
        assert_eq!(out.name, "motif-svg");
        assert_eq!(out.resvg, "0.50.0");
        assert_eq!(out.view_box, [0.0, 0.0, 200.0, 100.0]);
        let ink = out.ink_bounds.expect("inkBounds");
        assert!(
            (ink.x - 40.0).abs() < 1e-3 && (ink.y - 25.0).abs() < 1e-3,
            "inkBounds origin expected (40,25), got ({}, {})",
            ink.x,
            ink.y
        );
        assert!(
            !out.nodes.is_empty(),
            "expected at least one resolved painted node"
        );
        let node = &out.nodes[0];
        assert!(
            (node.bounds.x - 40.0).abs() < 1e-3 && (node.bounds.y - 25.0).abs() < 1e-3,
            "bounds origin expected (40,25), got ({}, {})",
            node.bounds.x,
            node.bounds.y
        );
        let has_translated_anchor = node.anchors.iter().any(|p| {
            (p[0] - 40.0).abs() < 1e-3 && (p[1] - 25.0).abs() < 1e-3
        });
        assert!(
            has_translated_anchor,
            "expected an anchor at translated origin (40,25), got {:?}",
            node.anchors
        );
        let has_untransformed = node.anchors.iter().any(|p| {
            p[0].abs() < 1e-3 && p[1].abs() < 1e-3
        });
        assert!(
            !has_untransformed,
            "must not report untransformed source origin (0,0) as an anchor: {:?}",
            node.anchors
        );
    }
}
