"""Laboratorio de permutaciones (backend/app/lab.py y /api/app/permutation) y datos del simulador."""

from __future__ import annotations

import json
import math

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.app import build, lab
from backend.events import fastperm
from test_app_build import AHORA, _mundo  # noqa: E402  (mundo sintético del test de la capa de datos)


@pytest.fixture(scope="module")
def datos(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("lab")
    eventos, _ = _mundo(tmp)
    build.build_all(tmp, eventos, tmp / "app", ["AAA", "BBB"], draws=300, motor="python", warmup=300, now=AHORA)
    return tmp


@pytest.fixture
def datos_lab(datos):
    return json.loads((datos / "app" / "lab.json").read_text(encoding="utf-8"))


@pytest.fixture
def client(datos, monkeypatch):
    monkeypatch.setenv("TFG_DATA_DIR", str(datos))
    return TestClient(app)


def test_build_deja_los_datos_del_laboratorio_y_los_coeficientes_del_simulador(datos, datos_lab):
    assert set(datos_lab) == {"draws", "seed", "events", "pools"} and datos_lab["draws"] == 300 and datos_lab["seed"] == 7
    assert {e["category"] for e in datos_lab["events"]} == {"resultados", "directivos"}
    assert set(datos_lab["pools"]) == {"AAA", "BBB"} and all(len(v) > 100 for v in datos_lab["pools"].values())
    meta = json.loads((datos / "app" / "meta.json").read_text(encoding="utf-8"))
    assert meta["schema"] == build.SCHEMA == 2
    nxt = json.loads((datos / "app" / "volatility.json").read_text(encoding="utf-8"))["symbols"]["AAA"]["next"]
    har, har_e = nxt["models"]["har"]["coef"], nxt["models"]["har_e"]["coef"]
    assert len(har) == 4 and len(har_e) == 5 and nxt["models"]["floor"] == 1e-4
    # con los coeficientes se reproduce la predicción guardada (lo que hará el simulador en JavaScript)
    x = [nxt["rng_today"], nxt["mean_5"], nxt["mean_22"]]
    pred = lambda c, v: c[0] + sum(b * a for b, a in zip(c[1:], v))
    assert math.isclose(max(pred(har, x), 1e-4), nxt["har"], rel_tol=1e-4)
    assert math.isclose(max(pred(har_e, [*x, 1.0]), 1e-4), nxt["har_e_event"], rel_tol=1e-4)
    assert math.isclose(max(pred(har_e, [*x, 0.0]), 1e-4), nxt["har_e_no_event"], rel_tol=1e-4)


def test_con_los_mismos_remuestreos_semilla_y_motor_reproduce_exactamente_el_estudio(datos, datos_lab):
    resumen = json.loads((datos / "app" / "events_summary.json").read_text(encoding="utf-8"))
    r = lab.run_lab(datos_lab, 300, 7, "python")
    assert r["engine"] == "python" and r["threads"] == 1 and r["draws"] == 300 and r["seconds"] > 0
    por_cat = {c["category"]: c for c in resumen["categories"]}
    assert {c["category"] for c in r["categories"]} == set(por_cat)
    for c in r["categories"]:
        # el JSON del estudio guarda 6 decimales; salvo ese redondeo, son los mismos números
        assert c["p"] == pytest.approx(por_cat[c["category"]]["p"], abs=1e-6) and c["p_abs"] == pytest.approx(por_cat[c["category"]]["p_abs"], abs=1e-6)
    assert r["threshold"] == pytest.approx(resumen["threshold"]) and r["min_p"] == pytest.approx(1 / 301)
    assert r["resamples"] == 300 * 2 * len(r["categories"]) and r["rate"] == pytest.approx(r["resamples"] / r["seconds"])


def test_con_otra_semilla_cambian_los_p_solo_por_ruido_de_monte_carlo(datos_lab):
    a, b = lab.run_lab(datos_lab, 2000, 1, "python"), lab.run_lab(datos_lab, 2000, 2, "python")
    pa = {c["category"]: c["p"] for c in a["categories"]}
    pb = {c["category"]: c["p"] for c in b["categories"]}
    assert pa != pb  # el ruido existe...
    for cat in pa:   # ...pero es pequeño: ~ 4 errores típicos de la diferencia de dos Monte Carlo
        p = (pa[cat] + pb[cat]) / 2
        assert abs(pa[cat] - pb[cat]) < 4 * math.sqrt(2 * p * (1 - p) / 2000) + 1e-9


def test_los_parametros_se_validan_con_mensajes_claros(datos_lab, monkeypatch):
    with pytest.raises(ValueError, match="de 100 a 50.000"):
        lab.run_lab(datos_lab, 1_000_000, 7, "python")
    with pytest.raises(ValueError, match="de 100"):
        lab.run_lab(datos_lab, 10, 7, "python")
    with pytest.raises(ValueError, match="Motor desconocido"):
        lab.run_lab(datos_lab, 300, 7, "gpu")
    with pytest.raises(ValueError, match="hilos"):
        lab.run_lab(datos_lab, 300, 7, "python", threads=-1)
    with pytest.raises(ValueError, match="semilla"):
        lab.run_lab(datos_lab, 300, -5, "python")
    monkeypatch.setattr(fastperm, "_core", None)
    with pytest.raises(ValueError, match="core/build.py"):
        lab.run_lab(datos_lab, 300, 7, "cpp")
    assert lab.run_lab(datos_lab, 300, 7, "auto")["engine"] == "python"  # sin núcleo, "auto" cae a Python


@pytest.mark.skipif(not fastperm.available(), reason="núcleo C++ sin compilar (python core/build.py)")
def test_el_motor_cpp_acepta_muchos_mas_remuestreos_y_da_p_compatibles(datos_lab):
    r = lab.run_lab(datos_lab, 200_000, 7, "cpp", threads=1)
    assert r["engine"] == "cpp" and r["threads"] == 1 and r["rate"] > 0
    r_all = lab.run_lab(datos_lab, 200_000, 7, "cpp", threads=0)
    assert r_all["threads"] == fastperm.max_threads()
    assert [c["p"] for c in r["categories"]] == [c["p"] for c in r_all["categories"]]  # no depende de los hilos
    py = lab.run_lab(datos_lab, 20_000, 7, "python")
    for c_cpp, c_py in zip(r["categories"], py["categories"]):
        p = (c_cpp["p"] + c_py["p"]) / 2
        assert abs(c_cpp["p"] - c_py["p"]) < 5 * math.sqrt(p * (1 - p) / 20_000 * 2) + 1e-3


def test_la_api_del_laboratorio(client):
    r = client.get("/api/app/permutation", params={"draws": 300, "engine": "python", "seed": 7})
    assert r.status_code == 200 and r.json()["engine"] == "python" and len(r.json()["categories"]) == 2
    assert client.get("/api/app/permutation", params={"draws": 5, "engine": "python"}).status_code == 400
    assert "de 100" in client.get("/api/app/permutation", params={"draws": 5, "engine": "python"}).json()["detail"]
    assert client.get("/api/app/permutation", params={"engine": "gpu"}).status_code == 400
    por_defecto = client.get("/api/app/permutation", params={"engine": "python"}).json()
    assert por_defecto["draws"] == 20_000  # con Python, el valor por defecto es el máximo razonable de esperar
    engine = client.get("/api/app/engine").json()
    assert engine["limits"] == {"min_draws": 100, "max_draws": {"cpp": 5_000_000, "python": 50_000}}


def test_placebo_y_sin_datos(client, tmp_path, monkeypatch):
    placebo = client.get("/api/app/placebo").json()
    assert set(placebo) == {"AAA", "BBB"}
    for valores in placebo.values():
        assert valores == sorted(valores) and valores[0] >= 0 and len(valores) > 100
    monkeypatch.setenv("TFG_DATA_DIR", str(tmp_path / "vacio"))
    vacio = TestClient(app)
    for ruta in ("permutation", "placebo"):
        r = vacio.get(f"/api/app/{ruta}")
        assert r.status_code == 404 and "python -m backend.app.build" in r.json()["detail"]
    assert "build_tone" in vacio.get("/api/app/tone").json()["detail"]
