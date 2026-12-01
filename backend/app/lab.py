"""Laboratorio de permutaciones: recalcula en vivo los p-valores del estudio de eventos.

Usa los eventos independientes y las fechas al azar que guarda `build` en data/app/lab.json y la misma función del estudio
(`study.summarize`), así que con los mismos remuestreos, semilla y motor reproduce EXACTAMENTE los p del estudio; con otra
semilla da p ligeramente distintos (el ruido del Monte Carlo ≈ √(p(1−p)/remuestreos)). Mide el tiempo del cálculo."""

from __future__ import annotations

import time

from backend.events import fastperm
from backend.events.study import summarize

MAX_DRAWS = {"cpp": 5_000_000, "python": 50_000}
MIN_DRAWS = 100


def limits() -> dict:
    return {"min_draws": MIN_DRAWS, "max_draws": dict(MAX_DRAWS)}


def run_lab(lab: dict, draws: int, seed: int = 7, engine: str = "auto", threads: int = 0) -> dict:
    """Recalcula los p de cada categoría. Lanza ValueError con un mensaje claro si los parámetros no valen."""
    try:
        resolved = fastperm.resolve_engine(engine)
    except RuntimeError as exc:
        raise ValueError(str(exc)) from None
    except ValueError as exc:
        raise ValueError(str(exc)) from None
    if not MIN_DRAWS <= draws <= MAX_DRAWS[resolved]:
        raise ValueError(f"Con el motor {resolved} los remuestreos van de {MIN_DRAWS:,} a {MAX_DRAWS[resolved]:,}".replace(",", "."))
    if threads < 0 or threads > 256:
        raise ValueError("Los hilos van de 0 (todos) a 256")
    if seed < 0 or seed > 2**31:
        raise ValueError("La semilla va de 0 a 2.147.483.648".replace(",", "."))
    used_threads = (threads or fastperm.max_threads()) if resolved == "cpp" else 1
    start = time.perf_counter()
    rows = summarize(lab["events"], lab["pools"], draws, seed, resolved, threads)
    seconds = max(time.perf_counter() - start, 1e-9)
    tests = 2 * len(rows)  # por categoría: el p con signo y el de magnitud
    return {
        "engine": resolved, "threads": used_threads, "draws": draws, "seed": seed, "seconds": seconds,
        "resamples": draws * tests, "rate": draws * tests / seconds, "min_p": 1 / (draws + 1),
        "threshold": 0.05 / max(tests, 1),
        "categories": [{k: row[k] for k in ("category", "n", "mean_car1", "mean_abs_car1", "expected_abs", "p", "p_abs")} for row in rows],
    }
