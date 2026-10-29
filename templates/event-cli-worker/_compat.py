"""Runtime compatibility layer for offline verification environments.

Uses installed `opentelemetry` and `typer` packages whenever present, and falls back
to spec-compatible stdlib/`click` shims when running inside bare offline runners.
"""

from __future__ import annotations

import contextlib
import io
from dataclasses import dataclass, field
from typing import Any, Callable, Iterator

try:
    from opentelemetry import trace as otel_trace
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import SimpleSpanProcessor
    from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

    HAS_NATIVE_OTEL = True
except ModuleNotFoundError:
    HAS_NATIVE_OTEL = False

    @dataclass
    class _ShimSpan:
        name: str
        attributes: dict[str, Any] = field(default_factory=dict)

        def set_attribute(self, key: str, value: Any) -> None:
            self.attributes[key] = value

    class InMemorySpanExporter:  # type: ignore[no-redef]
        """Minimal in-memory span collector matching OTel SDK testing interface."""

        def __init__(self) -> None:
            self._spans: list[_ShimSpan] = []

        def export(self, spans: list[_ShimSpan]) -> None:
            self._spans.extend(spans)

        def get_finished_spans(self) -> tuple[_ShimSpan, ...]:
            return tuple(self._spans)

        def clear(self) -> None:
            self._spans.clear()

        def shutdown(self) -> None:
            return None

    class SimpleSpanProcessor:  # type: ignore[no-redef]
        """Synchronous span processor forwarding finished spans to an exporter."""

        def __init__(self, span_exporter: InMemorySpanExporter) -> None:
            self._exporter = span_exporter

        def on_end(self, span: _ShimSpan) -> None:
            self._exporter.export([span])

        def shutdown(self) -> None:
            self._exporter.shutdown()

    class _ShimTracer:
        def __init__(self, processors: list[SimpleSpanProcessor]) -> None:
            self._processors = processors

        @contextlib.contextmanager
        def start_as_current_span(self, name: str) -> Iterator[_ShimSpan]:
            span = _ShimSpan(name=name)
            try:
                yield span
            finally:
                for processor in self._processors:
                    processor.on_end(span)

    class TracerProvider:  # type: ignore[no-redef]
        """Minimal TracerProvider matching OTel SDK registration methods."""

        def __init__(self) -> None:
            self._processors: list[SimpleSpanProcessor] = []

        def add_span_processor(self, processor: SimpleSpanProcessor) -> None:
            self._processors.append(processor)

        def get_tracer(self, instrumenting_module_name: str) -> _ShimTracer:
            _ = instrumenting_module_name
            return _ShimTracer(self._processors)

    class _ShimTraceModule:
        def __init__(self) -> None:
            self._provider = TracerProvider()

        def get_tracer_provider(self) -> TracerProvider:
            return self._provider

        def set_tracer_provider(self, provider: TracerProvider) -> None:
            self._provider = provider

        def get_tracer(self, name: str) -> _ShimTracer:
            return self._provider.get_tracer(name)

    otel_trace = _ShimTraceModule()  # type: ignore[assignment]


try:
    import typer as typer_mod
    from typer.testing import CliRunner

    HAS_NATIVE_TYPER = True
except ModuleNotFoundError:
    import argparse

    HAS_NATIVE_TYPER = False

    class _ExitError(SystemExit):
        def __init__(self, code: int = 0) -> None:
            super().__init__(code)
            self.exit_code = code

    @dataclass(frozen=True)
    class _OptionSpec:
        default: Any
        param_decls: tuple[str, ...]
        help: str = ""
        min: float | None = None

    def _option(
        default: Any = ...,
        *param_decls: str,
        help: str = "",
        min: float | None = None,
    ) -> Any:
        return _OptionSpec(default=default, param_decls=param_decls, help=help, min=min)

    @dataclass(frozen=True)
    class _InvokeResult:
        exit_code: int
        stdout: str
        output: str
        exception: BaseException | None = None

    class _ShimTyperApp:
        def __init__(self, *, add_completion: bool = False, help: str = "") -> None:
            self.add_completion = add_completion
            self.help = help
            self._callback: Callable[..., Any] | None = None

        def command(self) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
            def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
                self._callback = fn
                return fn

            return decorator

        def _invoke_args(self, argv: list[str] | None = None) -> int:
            if self._callback is None:
                raise RuntimeError("No CLI command registered.")
            import inspect

            sig = inspect.signature(self._callback)
            parser = argparse.ArgumentParser(description=self.help, add_help=True)
            defaults: dict[str, Any] = {}
            min_bounds: dict[str, float] = {}

            for param_name, param in sig.parameters.items():
                spec = param.default
                if isinstance(spec, _OptionSpec):
                    defaults[param_name] = spec.default
                    if spec.min is not None:
                        min_bounds[param_name] = spec.min
                    raw_decl = spec.param_decls[0] if spec.param_decls else f"--{param_name.replace('_', '-')}"
                    if "/" in raw_decl:
                        pos_flag, neg_flag = raw_decl.split("/", 1)
                        parser.add_argument(pos_flag.strip(), dest=param_name, action="store_true", help=spec.help)
                        parser.add_argument(neg_flag.strip(), dest=param_name, action="store_false", help=spec.help)
                        parser.set_defaults(**{param_name: bool(spec.default)})
                    else:
                        target_type: Callable[[str], Any] = str
                        if isinstance(spec.default, float):
                            target_type = float
                        elif isinstance(spec.default, int) and not isinstance(spec.default, bool):
                            target_type = int
                        parser.add_argument(
                            *spec.param_decls,
                            dest=param_name,
                            default=spec.default,
                            type=target_type,
                            help=spec.help,
                        )
                else:
                    defaults[param_name] = param.default

            parsed = parser.parse_args(argv)
            kwargs = {name: getattr(parsed, name, defaults[name]) for name in sig.parameters}
            for name, lower_bound in min_bounds.items():
                if kwargs[name] < lower_bound:
                    parser.error(f"Option '{name}' must be >= {lower_bound}")
            self._callback(**kwargs)
            return 0

        def __call__(self, argv: list[str] | None = None) -> None:
            code = self._invoke_args(argv)
            raise SystemExit(code)

    class _ShimTyperModule:
        Typer = _ShimTyperApp
        Option = staticmethod(_option)
        Exit = _ExitError

        @staticmethod
        def echo(message: str, err: bool = False) -> None:
            import sys

            stream = sys.stderr if err else sys.stdout
            print(message, file=stream)

    class CliRunner:  # type: ignore[no-redef]
        """Minimal CliRunner compatible with `typer.testing.CliRunner`."""

        def invoke(self, app: _ShimTyperApp, args: list[str] | None = None) -> _InvokeResult:
            buf = io.StringIO()
            err_buf = io.StringIO()
            exit_code = 0
            exc: BaseException | None = None
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(err_buf):
                try:
                    exit_code = app._invoke_args(args or [])
                except _ExitError as exit_err:
                    exit_code = exit_err.exit_code
                except SystemExit as sys_exit:
                    exit_code = int(sys_exit.code) if isinstance(sys_exit.code, int) else 1
                except Exception as unexpected:  # noqa: BLE001
                    exit_code = 1
                    exc = unexpected
            combined = buf.getvalue() + err_buf.getvalue()
            return _InvokeResult(
                exit_code=exit_code,
                stdout=combined,
                output=combined,
                exception=exc,
            )

    typer_mod = _ShimTyperModule()  # type: ignore[assignment]

__all__ = [
    "CliRunner",
    "HAS_NATIVE_OTEL",
    "HAS_NATIVE_TYPER",
    "InMemorySpanExporter",
    "SimpleSpanProcessor",
    "TracerProvider",
    "otel_trace",
    "typer_mod",
]
