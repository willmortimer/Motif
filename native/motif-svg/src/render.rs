//! SVG load, inspect helpers, and PNG render.

use resvg::tiny_skia;
use std::path::Path;
use usvg::{Node, Options, Tree};

/// Read file bytes, reject active content, parse with usvg (no network fetch).
pub fn load_tree(path: &Path) -> Result<(Tree, String), String> {
    let data = std::fs::read(path).map_err(|e| format!("read {}: {e}", path.display()))?;
    let text = svg_text_from_bytes(&data)?;
    reject_active_content(&text)?;
    let tree = Tree::from_str(&text, &parse_options()).map_err(|e| format!("parse: {e}"))?;
    Ok((tree, text))
}

fn parse_options() -> Options<'static> {
    let mut opt = Options::default();
    // Do not resolve filesystem or remote href strings (usvg never does HTTP itself).
    opt.image_href_resolver = usvg::ImageHrefResolver {
        resolve_data: usvg::ImageHrefResolver::default_data_resolver(),
        resolve_string: Box::new(|_href, _opt| None),
    };
    opt
}

fn svg_text_from_bytes(data: &[u8]) -> Result<String, String> {
    // Gzip SVGZ magic.
    if data.len() >= 2 && data[0] == 0x1f && data[1] == 0x8b {
        let decompressed =
            usvg::decompress_svgz(data).map_err(|e| format!("svgz decompress: {e}"))?;
        String::from_utf8(decompressed).map_err(|e| format!("svgz utf-8: {e}"))
    } else {
        String::from_utf8(data.to_vec()).map_err(|e| format!("utf-8: {e}"))
    }
}

/// Simple pre-parse guard: reject `<script` or `onload=` (case-insensitive).
pub fn reject_active_content(text: &str) -> Result<(), String> {
    let lower = text.to_ascii_lowercase();
    if lower.contains("<script") || lower.contains("onload=") {
        return Err("active content".to_string());
    }
    Ok(())
}

/// External means href starting with http:, https:, file:, or //.
pub fn has_external_refs(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let needle = b"href=";
    let mut i = 0;
    while i + needle.len() <= bytes.len() {
        if &bytes[i..i + needle.len()] == needle {
            if let Some(value) = attr_value_after(&lower[i + needle.len()..]) {
                let v = value.trim();
                if v.starts_with("http:")
                    || v.starts_with("https:")
                    || v.starts_with("file:")
                    || v.starts_with("//")
                {
                    return true;
                }
            }
            i += needle.len();
        } else {
            i += 1;
        }
    }
    false
}

fn attr_value_after(rest: &str) -> Option<&str> {
    let rest = rest.trim_start();
    let bytes = rest.as_bytes();
    if bytes.is_empty() {
        return None;
    }
    match bytes[0] {
        b'"' => {
            let end = rest[1..].find('"')?;
            Some(&rest[1..1 + end])
        }
        b'\'' => {
            let end = rest[1..].find('\'')?;
            Some(&rest[1..1 + end])
        }
        _ => {
            let end = rest
                .find(|c: char| c.is_whitespace() || c == '>' || c == '/')
                .unwrap_or(rest.len());
            Some(&rest[..end])
        }
    }
}

/// Parse `viewBox="x y w h"` from source; null/None if missing or malformed.
pub fn parse_view_box(text: &str) -> Option<[f64; 4]> {
    let lower = text.to_ascii_lowercase();
    let idx = lower.find("viewbox=")?;
    let value = attr_value_after(&text[idx + "viewbox=".len()..])?;
    let parts: Vec<&str> = value
        .split(|c: char| c.is_whitespace() || c == ',')
        .filter(|s| !s.is_empty())
        .collect();
    if parts.len() != 4 {
        return None;
    }
    let x = parts[0].parse().ok()?;
    let y = parts[1].parse().ok()?;
    let w = parts[2].parse().ok()?;
    let h = parts[3].parse().ok()?;
    Some([x, y, w, h])
}

/// Count element-ish nodes (every `Node`, including nested groups / subroots).
pub fn count_nodes(tree: &Tree) -> usize {
    // Root group counts as one container node.
    1 + count_nodes_in_group(tree.root())
}

fn count_nodes_in_group(group: &usvg::Group) -> usize {
    let mut n = 0;
    for node in group.children() {
        n += 1;
        if let Node::Group(g) = node {
            n += count_nodes_in_group(g);
        }
        node.subroots(|sub| {
            n += 1; // subroot group
            n += count_nodes_in_group(sub);
        });
    }
    n
}

/// Count path-like paint nodes (`Node::Path`).
pub fn count_path_nodes(tree: &Tree) -> usize {
    count_paths_in_group(tree.root())
}

fn count_paths_in_group(group: &usvg::Group) -> usize {
    let mut n = 0;
    for node in group.children() {
        match node {
            Node::Path(_) => n += 1,
            Node::Group(g) => n += count_paths_in_group(g),
            Node::Image(_) | Node::Text(_) => {}
        }
        node.subroots(|sub| {
            n += count_paths_in_group(sub);
        });
    }
    n
}

/// Bounds from layer bbox when available, else tree size at origin.
pub fn tree_bounds(tree: &Tree) -> (f64, f64, f64, f64) {
    if let Some(bbox) = tree.root().abs_layer_bounding_box() {
        (
            bbox.x() as f64,
            bbox.y() as f64,
            bbox.width() as f64,
            bbox.height() as f64,
        )
    } else {
        let size = tree.size();
        (0.0, 0.0, size.width() as f64, size.height() as f64)
    }
}

/// Render SVG into a pixmap of exactly `width` × `height` and write PNG.
pub fn render_png(tree: &Tree, width: u32, height: u32, output: &Path) -> Result<(), String> {
    if width == 0 || height == 0 {
        return Err("width and height must be > 0".to_string());
    }
    let mut pixmap = tiny_skia::Pixmap::new(width, height)
        .ok_or_else(|| "failed to allocate pixmap".to_string())?;

    let sx = width as f32 / tree.size().width();
    let sy = height as f32 / tree.size().height();
    let transform = tiny_skia::Transform::from_scale(sx, sy);
    resvg::render(tree, transform, &mut pixmap.as_mut());

    if let Some(parent) = output.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("create output dir {}: {e}", parent.display()))?;
        }
    }
    pixmap
        .save_png(output)
        .map_err(|e| format!("write png {}: {e}", output.display()))?;
    Ok(())
}
