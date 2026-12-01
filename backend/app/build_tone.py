"""Tono de los comunicados para la interfaz: las cuatro variantes (lexicón o FinBERT, texto entero o solo citas).

    python -m backend.app.build_tone              # lexicón (rápido); FinBERT queda como "pendiente"
    python -m backend.app.build_tone --finbert    # las cuatro variantes (descarga FinBERT la primera vez)

Escribe data/app/tone.json con, por variante, los puntos (tono relativo y reacción de cada comunicado) y los cuatro contrastes
de `evaluate_tone` con su p por permutaciones. El umbral de Bonferroni cuenta SIEMPRE las cuatro variantes (4 × 4 contrastes),
estén calculadas o no, para no relajarlo por no haber probado alguna."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from backend.app.build import _es, write_json
from backend.events.evaluate_tone import load_records, tone_contrasts
from backend.events.tone_finbert import MODEL, PARTS

VARIANTS_TOTAL = 4
CONTRASTS_PER_VARIANT = 4
MIN_EVENTS = 20
METHOD_LABEL = {"lexicon": "Lexicón propio", "finbert": "FinBERT"}
PART_LABEL = {"all": "todo el comunicado", "quotes": "solo las citas del CEO"}


def variant_key(method: str, part: str) -> str:
    return f"{method}-{part}"


def variant_payload(method: str, part: str, recs: list[dict], no_part: int, draws: int) -> dict:
    return {
        "key": variant_key(method, part), "method": method, "part": part,
        "label": f"{METHOD_LABEL[method]} · {PART_LABEL[part]}", "n": len(recs), "no_part": no_part,
        "contrasts": tone_contrasts(recs, draws),
        "points": [{"symbol": r["symbol"], "session": r["session"], "tone": r["tone_rel"], "car1": r["car1"]} for r in recs],
    }


def significant_contrasts(variant: dict, threshold: float) -> list[str]:
    c = variant["contrasts"]
    names = {"spearman": "correlación tono–CAR", "abs_spearman": "|tono|–|CAR|", "tercile_gap": "diferencia entre terciles"}
    return [names[k] for k in names if c[k]["p"] < threshold]


def tone_headline(variants: list[dict], threshold: float, missing: list[str]) -> str:
    """"Lectura rápida" del comparador de tono, desde los números."""
    if not variants:
        return "Aún no hay variantes de tono calculadas: ejecuta python -m backend.app.build_tone."
    hits = [(v["label"], significant_contrasts(v, threshold)) for v in variants]
    hits = [(label, names) for label, names in hits if names]
    ns = [v["n"] for v in variants]
    power = max(v["contrasts"]["min_corr"] for v in variants)
    size = f"{min(ns)}" if min(ns) == max(ns) else f"{min(ns)} a {max(ns)}"
    if hits:
        text = "Superan el umbral de Bonferroni (p < " + _es(threshold, 4) + "): " + "; ".join(f"{label} ({', '.join(names)})" for label, names in hits) + "."
    else:
        text = (f"Ninguna de las {len(variants)} variantes calculadas supera el umbral de Bonferroni (p < {_es(threshold, 4)}): "
                f"el tono del comunicado, por sí solo, no predice la reacción de la acción con estos datos.")
    text += f" Con {size} comunicados solo se distinguirían del azar correlaciones de ±{_es(power, 2)} o más."
    if missing:
        text += f" Faltan por calcular: {', '.join(missing)}."
    return text


def build_tone(data_dir: Path, events_path: Path | None, finbert: bool, draws: int = 5000, category: str = "resultados",
               model: str = MODEL, device: str = "auto") -> dict:
    methods = ["lexicon", "finbert"] if finbert else ["lexicon"]
    variants, skipped = [], []
    for method in methods:
        for part in PARTS:
            args = argparse.Namespace(events=events_path, data_dir=data_dir, category=category, metodo=method, parte=part,
                                      modelo=model, device=device)
            recs, no_part = load_records(args)
            if len(recs) < MIN_EVENTS:
                skipped.append(f"{METHOD_LABEL[method]} · {PART_LABEL[part]} (solo {len(recs)} comunicados)")
                continue
            variants.append(variant_payload(method, part, recs, no_part, draws))
    done = {v["key"] for v in variants}
    missing = [f"{METHOD_LABEL[m]} · {PART_LABEL[p]}" for m in ("lexicon", "finbert") for p in PARTS if variant_key(m, p) not in done]
    threshold = 0.05 / (VARIANTS_TOTAL * CONTRASTS_PER_VARIANT)
    return {
        "category": category, "draws": draws, "threshold": threshold, "variants_total": VARIANTS_TOTAL,
        "variants": variants, "missing": missing, "skipped": skipped,
        "missing_command": "python -m backend.app.build_tone --finbert" if any("FinBERT" in m for m in missing) else None,
        "headline": tone_headline(variants, threshold, missing),
    }


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description="Calcula el tono de los comunicados para la interfaz (data/app/tone.json).")
    p.add_argument("--data-dir", type=Path, default=Path("data"))
    p.add_argument("--events", type=Path, default=None)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--finbert", action="store_true", help="incluye FinBERT (necesita transformers; descarga el modelo la primera vez)")
    p.add_argument("--draws", type=int, default=5000, help="remuestreos de cada contraste (como evaluate_tone)")
    p.add_argument("--category", default="resultados")
    p.add_argument("--modelo", default=MODEL)
    p.add_argument("--device", default="auto")
    args = p.parse_args(argv)
    if not (args.data_dir / "events").exists():
        raise SystemExit(f"\nNo encuentro {args.data_dir / 'events'}: ejecuta el comando desde la carpeta del proyecto o usa --data-dir.")
    out_dir = args.out or args.data_dir / "app"
    print(f"\nCalculando el tono ({'lexicón y FinBERT' if args.finbert else 'solo lexicón'}); puede tardar unos minutos...")
    data = build_tone(args.data_dir, args.events, args.finbert, args.draws, args.category, args.modelo, args.device)
    path = write_json(out_dir, "tone.json", data)
    for v in data["variants"]:
        c = v["contrasts"]
        print(f"  {v['label']:<44}{v['n']:>4} comunicados · Spearman {c['spearman']['value']:+.3f} (p = {c['spearman']['p']:.4f})")
    for m in data["missing"]:
        print(f"  pendiente: {m}")
    print(f"\nLectura rápida: {data['headline']}\n\nEscrito {path} ({path.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
