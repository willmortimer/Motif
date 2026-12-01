//! motif-svg — native Motif SVG worker (inspect / resolve / bounds / render / geometry).

mod protocol;
mod render;

use clap::{Parser, Subcommand};
use protocol::{
    fail, ok_true, print_json, BoundsOut, GeometryOut, InspectOut, RenderOut, VersionOut,
    RESVG_VERSION,
};
use std::path::PathBuf;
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
        Commands::Bounds { file } => cmd_bounds(&file),
        Commands::Render {
            file,
            width,
            height,
            output,
        } => cmd_render(&file, width, height, &output),
        Commands::Geometry { file } => cmd_geometry(&file),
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
