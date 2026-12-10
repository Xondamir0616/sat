"""Optional review-only page rasterization and English OCR using local tools."""

import subprocess
import sys


def render(source, page, target, ocr):
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from worker_limits import limit_memory

    limit_memory()
    if sys.platform.startswith("linux"):
        import resource

        resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1048576, 16 * 1048576))
    subprocess.run(
        [
            "pdftoppm",
            "-f",
            page,
            "-l",
            page,
            "-scale-to",
            "1600",
            "-singlefile",
            "-png",
            source,
            target,
        ],
        check=True,
        timeout=25,
    )
    if ocr:
        subprocess.run(
            ["tesseract", target + ".png", target, "-l", "eng"], check=True, timeout=20
        )


if __name__ == "__main__":
    render(*sys.argv[1:4], sys.argv[4] == "ocr")
