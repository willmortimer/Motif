"""Compare preferences persist on the registered project."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from motif_server.api.app import create_app


def test_compare_preference_survives_a_new_client(tmp_path: Path) -> None:
    app = create_app(project_root=tmp_path, workers=0)
    body = {"left": "kage-mark/default", "right": "kage-mark/presentation", "choice": "left"}
    with TestClient(app) as client:
        created = client.post("/api/v1/preferences", json=body)
        assert created.status_code == 200
        assert created.json()["preferences"][-1]["choice"] == "left"
    with TestClient(create_app(project_root=tmp_path, workers=0)) as client:
        listed = client.get("/api/v1/preferences")
    assert listed.status_code == 200
    preferences = listed.json()["preferences"]
    assert preferences[-1]["left"] == "kage-mark/default"
    assert preferences[-1]["choice"] == "left"


def test_compare_preference_ignores_foreign_project_root(tmp_path: Path) -> None:
    registered = tmp_path / "registered"
    foreign = tmp_path / "foreign"
    registered.mkdir()
    foreign.mkdir()
    app = create_app(project_root=registered, workers=0)
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/preferences",
            json={
                "left": "a/a",
                "right": "b/b",
                "choice": "right",
                "projectRoot": str(foreign),
            },
        )
    assert response.status_code == 200
    assert not (foreign / ".motif").exists()
    assert (registered / ".motif").exists()
