"""Deterministic stand-ins for the persistence coordinator's timers."""

from __future__ import annotations

from collections.abc import Callable

from backend.simulation.persistence_coordinator import TimerLike


class FakeTimer(TimerLike):
    def __init__(self, delay_seconds: float, callback: Callable[[], None]) -> None:
        self.delay_seconds = delay_seconds
        self.callback = callback
        self.started = False
        self.cancelled = False

    def start(self) -> None:
        self.started = True

    def cancel(self) -> None:
        self.cancelled = True

    def fire(self) -> None:
        if not self.cancelled:
            self.callback()


class FakeTimerFactory:
    def __init__(self) -> None:
        self.timers: list[FakeTimer] = []

    def __call__(self, delay_seconds: float, callback: Callable[[], None]) -> FakeTimer:
        timer = FakeTimer(delay_seconds, callback)
        self.timers.append(timer)
        return timer

    def fire_latest(self) -> None:
        for timer in reversed(self.timers):
            if not timer.cancelled:
                timer.fire()
                return
        raise AssertionError("No active timer was scheduled.")
