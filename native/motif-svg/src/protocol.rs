//! JSON stdout protocol helpers for motif-svg.

use serde::{Deserialize, Serialize};
use std::process::ExitCode;

/// Version string reported by `motif-svg version` (matches Cargo.toml `resvg` pin line).
pub const RESVG_VERSION: &str = "0.50.0";

#[derive(Serialize)]
pub struct VersionOut {
    pub name: &'static str,
    pub resvg: &'static str,
}

#[derive(Serialize)]
pub struct OkTrue {
    pub ok: bool,
}

#[derive(Serialize)]
pub struct OkFalse {
    pub ok: bool,
    pub error: String,
}

#[derive(Serialize)]
pub struct InspectOut {
    pub width: f64,
    pub height: f64,
    #[serde(rename = "viewBox")]
    pub view_box: Option<[f64; 4]>,
    pub nodes: usize,
    #[serde(rename = "hasExternalRefs")]
    pub has_external_refs: bool,
}

#[derive(Serialize)]
pub struct BoundsOut {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Serialize)]
pub struct RenderOut {
    pub ok: bool,
    pub width: u32,
    pub height: u32,
    pub output: String,
}

#[derive(Serialize)]
pub struct GeometryOut {
    pub ok: bool,
    pub nodes: usize,
}

/// Jobs file for `motif-svg batch --jobs <file>`.
#[derive(Debug, Deserialize)]
pub struct BatchJobs {
    pub items: Vec<BatchJobItem>,
}

#[derive(Debug, Deserialize)]
pub struct BatchJobItem {
    pub id: String,
    pub file: String,
    pub width: u32,
    pub height: u32,
    pub output: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct BatchOut {
    pub ok: bool,
    pub name: &'static str,
    pub resvg: &'static str,
    pub count: usize,
    pub items: Vec<BatchItemOut>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct BatchItemOut {
    pub id: String,
    pub width: u32,
    pub height: u32,
    pub output: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct BoundsRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct ResolvedNode {
    pub id: Option<String>,
    pub tag: String,
    pub anchors: Vec<[f64; 2]>,
    pub extrema: Vec<[f64; 2]>,
    pub bounds: BoundsRect,
}

/// Success payload for `motif-svg resolved --file <svg>`.
#[derive(Debug, Serialize, PartialEq)]
pub struct ResolvedOut {
    pub ok: bool,
    pub name: &'static str,
    pub resvg: &'static str,
    #[serde(rename = "viewBox")]
    pub view_box: [f64; 4],
    #[serde(rename = "inkBounds")]
    pub ink_bounds: Option<BoundsRect>,
    pub nodes: Vec<ResolvedNode>,
}

/// Axis-aligned extrema for `motif-svg measure`.
#[derive(Debug, Serialize, PartialEq)]
pub struct ExtremaOut {
    #[serde(rename = "minX")]
    pub min_x: f64,
    #[serde(rename = "maxX")]
    pub max_x: f64,
    #[serde(rename = "minY")]
    pub min_y: f64,
    #[serde(rename = "maxY")]
    pub max_y: f64,
}

/// Success payload for `motif-svg measure` (one SVG path `d`).
#[derive(Debug, Serialize, PartialEq)]
pub struct MeasureOut {
    pub ok: bool,
    pub length: f64,
    #[serde(rename = "nearestPoint")]
    pub nearest_point: Option<[f64; 2]>,
    pub extrema: ExtremaOut,
    pub flattened: Vec<[f64; 2]>,
}

pub fn print_json<T: Serialize>(value: &T) -> ExitCode {
    match serde_json::to_string(value) {
        Ok(s) => {
            println!("{s}");
            ExitCode::SUCCESS
        }
        Err(e) => fail(format!("json encode: {e}")),
    }
}

pub fn fail(error: impl Into<String>) -> ExitCode {
    let body = OkFalse {
        ok: false,
        error: error.into(),
    };
    match serde_json::to_string(&body) {
        Ok(s) => {
            println!("{s}");
            ExitCode::FAILURE
        }
        Err(_) => {
            // Last-resort fixed payload if encoding somehow fails.
            println!("{{\"ok\":false,\"error\":\"json encode failed\"}}");
            ExitCode::FAILURE
        }
    }
}

pub fn ok_true() -> ExitCode {
    print_json(&OkTrue { ok: true })
}
