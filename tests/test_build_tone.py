"""Tono para la interfaz (backend/app/build_tone.py y /api/app/tone)."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.app import build_tone
from backend.events import tone_finbert
from test_tone import _escenario  # noqa: E402  (escenario sintético de comunicados y reacciones)
from test_tone_finbert import _con_citas, fake_scorer  # noqa: E402


def test_con_un_tono_que_acompana_a_la_reaccion_el_titular_dice_que_supera_el_umbral(tmp_path):
    _escenario(tmp_path, correlacionado=True)
    _con_citas(tmp_path)
    data = build_tone.build_tone(tmp_path, None, finbert=False, draws=400)
    assert [v["key"] for v in data["variants"]] == ["lexicon-all", "lexicon-quotes"]
    assert data["threshold"] == pytest.approx(0.05 / 16) and data["variants_total"] == 4  # el umbral cuenta las 4 variantes
    assert data["missing"] == ["FinBERT · todo el comunicado", "FinBERT · solo las citas del CEO"]
    assert data["missing_command"] == "python -m backend.app.build_tone --finbert"
    v = data["variants"][0]
    assert v["n"] >= 20 and len(v["points"]) == v["n"] and v["contrasts"]["spearman"]["value"] > 0.4
    assert data["headline"].startswith("Superan el umbral de Bonferroni (p < 0,0031): Lexicón propio · todo el comunicado")
    assert "Faltan por calcular: FinBERT" in data["headline"] and "correlaciones de ±" in data["headline"]


def test_sin_relacion_el_titular_dice_que_ninguna_variante_supera_el_umbral(tmp_path, monkeypatch):
    monkeypatch.setattr(tone_finbert, "load_scorer", lambda *a, **k: fake_scorer)
    _escenario(tmp_path, correlacionado=False)
    _con_citas(tmp_path)
    data = build_tone.build_tone(tmp_path, None, finbert=True, draws=400)
    assert [v["key"] for v in data["variants"]] == ["lexicon-all", "lexicon-quotes", "finbert-all", "finbert-quotes"]
    assert data["missing"] == [] and data["missing_command"] is None
    assert data["headline"].startswith("Ninguna de las 4 variantes calculadas supera el umbral de Bonferroni (p < 0,0031)")
    assert "Faltan" not in data["headline"]


def test_sin_citas_la_variante_se_omite_y_se_dice(tmp_path):
    _escenario(tmp_path, correlacionado=False)  # los textos no tienen comillas
    data = build_tone.build_tone(tmp_path, None, finbert=False, draws=300)
    assert [v["key"] for v in data["variants"]] == ["lexicon-all"]
    assert any("solo las citas del CEO" in m for m in data["missing"]) and data["skipped"][0].endswith("(solo 0 comunicados)")


def test_el_titular_sin_variantes_y_las_significativas():
    assert "Aún no hay variantes" in build_tone.tone_headline([], 0.003, [])
    c = lambda p: {"value": 0.3, "p": p}
    v = {"label": "X", "n": 97, "contrasts": {"spearman": c(0.001), "abs_spearman": c(0.2), "tercile_gap": c(0.0005), "min_corr": 0.2}}
    assert build_tone.significant_contrasts(v, 0.0031) == ["correlación tono–CAR", "diferencia entre terciles"]


def test_la_linea_de_comandos_escribe_tone_json_y_la_api_lo_sirve(tmp_path, monkeypatch, capsys):
    _escenario(tmp_path, correlacionado=True)
    _con_citas(tmp_path)
    build_tone.main(["--data-dir", str(tmp_path), "--draws", "300"])
    out = capsys.readouterr().out
    assert "pendiente: FinBERT · todo el comunicado" in out and "Lectura rápida:" in out
    assert json.loads((tmp_path / "app" / "tone.json").read_text(encoding="utf-8"))["variants_total"] == 4
    monkeypatch.setenv("TFG_DATA_DIR", str(tmp_path))
    r = TestClient(app).get("/api/app/tone")
    assert r.status_code == 200 and len(r.json()["variants"]) == 2
    with pytest.raises(SystemExit, match="carpeta del proyecto"):
        build_tone.main(["--data-dir", str(tmp_path / "no-existe")])
