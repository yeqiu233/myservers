#!/usr/bin/env python3
"""从 extension 生成根目录 ZIP、版本专属 ZIP 和 update.json，同次提交。"""
from pathlib import Path
from hashlib import sha256
import json, re, zipfile

ROOT = Path(__file__).resolve().parent
EXT = ROOT / "extension"
MANIFEST = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))
FILES = sorted({p.name for p in EXT.iterdir() if p.is_file()} | {"release-files.json"})
NAME = re.compile(r"[a-z0-9][a-z0-9_.-]{0,95}\.(?:js|json|html|css|png|jpe?g|webp|svg|ico|txt)", re.I)
REQUIRED = {"manifest.json", "worker.js", "sites.js", "image.js", "popup.html", "popup.js", "update-core.js", "update-worker.js", "updater.html", "updater.js", "release-files.json"}
if (any(p.is_dir() for p in EXT.iterdir()) or not REQUIRED <= set(FILES) or len(FILES) > 64
        or len({n.lower() for n in FILES}) != len(FILES)
        or any(not NAME.fullmatch(n) or ".." in n or re.match(r"(con|prn|aux|nul|com[1-9]|lpt[1-9])\.", n, re.I) for n in FILES)):
    raise SystemExit("扩展文件清单不符合更新格式（仅允许平铺的扩展资源文件）")
(EXT / "release-files.json").write_text(json.dumps(FILES, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
data = {name: (EXT / name).read_bytes() for name in FILES}
if any(len(b) > 4 * 1024 * 1024 for b in data.values()) or sum(map(len, data.values())) > 16 * 1024 * 1024:
    raise SystemExit("扩展文件超过大小限制")
archive = ROOT / "ImageRight.zip"
with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for name, b in data.items():
        info = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o100644 << 16
        z.writestr(info, b)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None and all(z.read(name) == b for name, b in data.items())
raw = archive.read_bytes()
if len(raw) > 8 * 1024 * 1024:
    raise SystemExit("ZIP 超过大小限制")
versioned = f'updates/v{MANIFEST["version"]}/ImageRight.zip'
versioned_path = ROOT / versioned
if versioned_path.exists() and versioned_path.read_bytes() != raw:
    raise SystemExit("该版本专属 ZIP 已存在且内容不同；请递增版本号，不要覆盖已发布的历史包")
versioned_path.parent.mkdir(parents=True, exist_ok=True)
versioned_path.write_bytes(raw)
release = {
    "schema": 1,
    "archive": versioned,
    "version": MANIFEST["version"],
    "size": len(raw),
    "sha256": sha256(raw).hexdigest(),
    "files": [{"name": name, "size": len(b), "sha256": sha256(b).hexdigest()} for name, b in data.items()],
}
(ROOT / "update.json").write_text(json.dumps(release, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f'v{MANIFEST["version"]}: {len(FILES)} files, {len(raw)} bytes, SHA-256 {release["sha256"]}')
