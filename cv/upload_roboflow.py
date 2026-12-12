"""Upload sampled frames to a Roboflow project, keeping the per-video split and tags.

    pip install -r cv/requirements.txt
    ROBOFLOW_API_KEY=... python cv/upload_roboflow.py --workspace my-ws --project quadball-detector

Reads manifest.csv written by sample_frames.mjs. Each image is tagged with
`video:<youtubeId>` and `reason:<why it was sampled>` so you can filter in the
Roboflow UI. Roboflow skips images it already has, so re-running is safe.
"""

import argparse
import csv
import os
import sys
from pathlib import Path

from roboflow import Roboflow

DEFAULT_SAMPLE = Path(__file__).resolve().parent / "data" / "sample"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--workspace", required=True, help="Roboflow workspace slug")
    parser.add_argument("--project", required=True, help="Roboflow project slug")
    parser.add_argument("--sample", type=Path, default=DEFAULT_SAMPLE, help="sample_frames.mjs output directory")
    parser.add_argument("--batch", default="phase1-sample", help="batch name shown in Roboflow")
    parser.add_argument("--limit", type=int, default=None, help="upload at most N images (for a trial run)")
    args = parser.parse_args()

    api_key = os.environ.get("ROBOFLOW_API_KEY")
    if not api_key:
        sys.exit("Set ROBOFLOW_API_KEY (Roboflow → Settings → API Keys).")

    manifest = args.sample / "manifest.csv"
    with manifest.open(newline="") as f:
        rows = list(csv.DictReader(f))
    if args.limit is not None:
        rows = rows[: args.limit]

    project = Roboflow(api_key=api_key).workspace(args.workspace).project(args.project)

    failed = 0
    for i, row in enumerate(rows, 1):
        try:
            project.upload(
                image_path=str(args.sample / row["file"]),
                split=row["split"],
                batch_name=args.batch,
                tag_names=[f"video:{row['youtubeId']}", f"reason:{row['reason']}"],
                # Lets you jump from a confusing frame back to the moment in the video.
                metadata={"youtubeId": row["youtubeId"], "videoTime": float(row["videoTime"])},
                num_retry_uploads=3,
            )
        except Exception as err:  # keep going; one bad frame shouldn't stop 2,000 uploads
            failed += 1
            print(f"[fail] {row['file']}: {err}", file=sys.stderr)
        if i % 50 == 0 or i == len(rows):
            print(f"[{i}/{len(rows)}] uploaded ({failed} failed)")


if __name__ == "__main__":
    main()
