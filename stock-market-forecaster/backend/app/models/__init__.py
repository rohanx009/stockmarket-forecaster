"""Model utilities and shared training helpers."""
from __future__ import annotations

from typing import Callable, Optional


def build_keras_epoch_callback(
    tf_module,
    on_epoch_progress: Optional[Callable[[int, int], None]],
    total_epochs: int,
):
    """Build a Keras callback that reports 1-based epoch completion."""
    if on_epoch_progress is None:
        return None

    class _EpochProgressCallback(tf_module.keras.callbacks.Callback):
        def on_epoch_end(self, epoch, logs=None):
            on_epoch_progress(epoch + 1, total_epochs)

    return _EpochProgressCallback()
