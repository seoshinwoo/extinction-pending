"""Combine Blender-rendered PNG sequences into looping animated WebP files."""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--frame-duration", type=int, default=83)
    arguments = parser.parse_args()

    output_directory = Path(arguments.input).expanduser().resolve()
    for frames_directory in sorted(output_directory.glob("*-frames")):
        frame_paths = sorted(frames_directory.glob("*.png"))
        if not frame_paths:
            continue

        frames = [Image.open(path).convert("RGB") for path in frame_paths]
        output_path = output_directory / f"{frames_directory.name[:-7]}.webp"
        frames[0].save(
            output_path,
            save_all=True,
            append_images=frames[1:],
            duration=arguments.frame_duration,
            loop=0,
            format="WEBP",
            quality=82,
            method=4,
        )
        for frame in frames:
            frame.close()
        print(f"PREVIEW={output_path}")


if __name__ == "__main__":
    main()
