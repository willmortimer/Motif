//! JSON stdout protocol helpers for motif-svg.

use serde::Serialize;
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
