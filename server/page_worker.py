"""Optional review-only page rasterization and English OCR using local tools."""

import os
import subprocess
import sys


def render(source, page, target, ocr):
    if sys.platform.startswith("linux"):
        import resource

        cap = int(os.environ.get("SAT_IMPORT_MEMORY_MIB", "1024")) * 1048576
        resource.setrlimit(resource.RLIMIT_AS, (cap, cap))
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
