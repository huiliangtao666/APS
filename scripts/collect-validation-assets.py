"""Collect existing validation originals without publishing private bytes to Git.

Run with the workspace root. Originals remain in upload/; app copies go to its
ignored data directory. This does not import business data or execute prototypes.
"""
import csv
import hashlib
import io
import json
import subprocess
import sys
import zipfile
from pathlib import Path

project = Path(__file__).resolve().parent.parent
workspace = Path(sys.argv[1]).resolve()
store = project / 'server/data/knowledge-assets'
store.mkdir(parents=True, exist_ok=True)
assets = {}

def digest(data):
    return hashlib.sha256(data).hexdigest()

def add(key, data, name, kind, source, private=False, files=None):
    sha = digest(data)
    target = store / sha
    if target.exists():
        if digest(target.read_bytes()) != sha:
            raise ValueError('Stored asset mismatch: ' + key)
    else:
        target.write_bytes(data)
        target.chmod(0o600)
    assets[key] = dict(id=key, kind=kind, name=name, bytes=len(data), sha256=sha,
                       private=private, source=source, files=files or [])
    return assets[key]

def archive_member(archive, member):
    with zipfile.ZipFile(workspace / 'upload' / archive) as z:
        data = z.read(member)
    return data, dict(workspace='APS-Test', archive='upload/' + archive, member=member)

def original(key, archive, member, kind='prototype', expected=None):
    data, source = archive_member(archive, member)
    if expected and digest(data) != expected:
        raise ValueError('Original does not match the design manifest: ' + key)
    return add(key, data, Path(member).name, kind, source, True)

def package(parts):
    result = io.BytesIO()
    with zipfile.ZipFile(result, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in parts:
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, data)
    return result.getvalue()

public_prototypes = {
 'flow-r1':'docs/design/CR-UIUX-FLOW-20261031/D0-r1/prototype.html',
 'import-r1':'docs/requirements/proposals/CR-INPUT-SCHED-UX-20261102/r1/10-交互原型.html',
 'import-r2':'docs/requirements/proposals/CR-INPUT-SCHED-UX-20261102/r2/10-交互原型.html',
 'bulk-r1':'docs/requirements/proposals/CR-INPUT-SCHED-UX-20261102/large-preview-r1/07-交互原型.html',
 'bulk-r2':'docs/requirements/proposals/CR-INPUT-SCHED-UX-20261102/large-preview-r2/07-交互原型.html',
 'readiness-r2':'docs/requirements/proposals/CR-INPUT-SCHED-UX-20261102/large-preview-r2/12-A2就绪定位原型.html',
 'capacity-r1':'public/prototypes/capacity-overview-20261107.html',
}
for key, path in public_prototypes.items():
    add(key, (project / path).read_bytes(), Path(path).name, 'prototype', dict(path=path))

# Full HTML originals, including their embedded simulation data, not shell.html.
original('query-r2', 'CR-QUERY-REPORTS-20261102-设计交付.zip', 'APS五类业务查询_设计原型_R2_20261102.html',
         expected='3bbd8d510125e2f67da3e80b8887f63deeb5354fe451a1851b6f32677f132ffb')
original('query-r3', 'APS设备展示与查询默认全选_设计交付_20261102.zip', 'APS五类业务查询_设计原型_R3_默认全选_20261102.html',
         expected='4c7b06d9c0f77471c5ddea7a72287eb68701f69a15448215ad7023294380a011')
original('equipment-day', 'APS设备展示与查询默认全选_设计交付_20261102.zip', 'APS设备排程_紧凑展示原型_20261102.html',
         expected='4f8e75e2b590572ce5d393b53841f7e26cf5bfd1e3e318127c49c29b1699551e')
original('equipment-minute', 'APS五类查询全量与设备分钟排程CR_设计交付_20261102.zip', 'APS设备排程_分钟排程半小时展示原型_20261102.html')
original('mps-r1', 'APS生产主计划报表设计_20261103_R1.zip', 'APS生产主计划报表设计_20261103_R1/05-交互原型.html')
original('mps-oracle', 'APS生产主计划报表设计_20261103_R1.zip', 'APS生产主计划报表设计_20261103_R1/06-独立报表算例.json', 'text')
original('daily-oracle', 'APS每日数据模拟器设计_20261104_R1.zip', 'APS每日数据模拟器设计_20261104_R1/06-三日独立算例.json', 'text')

for key, name in [('mps-package', 'APS生产主计划报表设计_20261103_R1.zip'),
                  ('daily-package', 'APS每日数据模拟器设计_20261104_R1.zip')]:
    add(key, (workspace / 'upload' / name).read_bytes(), name, 'dataset', dict(workspace='APS-Test', path='upload/' + name), True)

business = project / 'docs/requirements/proposals/CR-INPUT-DATA-20261031/r1/肉食品仿真数据_202611_合并图示版.xlsx'
parameter = workspace / 'upload/APS配置参数梳理_20261101.xlsx'
parts = [(business.name, business.read_bytes()), (parameter.name, parameter.read_bytes())]
expected = ['c4c2d40b82fd63a60b7ebbe269aecd4208e49f1f612ee0164b963b948a8b56d0',
            'e8b73e882e66b2e19ab7cb639c7a17e8830d08c0f485667484141837794f4d24']
assert [digest(data) for _, data in parts] == expected
add('original-meat', package(parts), '肉食品仿真原件_B与P.zip', 'dataset', dict(manifest='docs/requirements/proposals/CR-QUERY-REPORTS-20261102/r1/06-原型及来源清单.json'), True,
    [dict(name=name, bytes=len(data), sha256=digest(data)) for name, data in parts])

v2path = workspace / 'upload/APS肉食品仿真数据_完整V2.0_20261102.zip/dataset.zip'
with zipfile.ZipFile(v2path) as z:
    rows = [dict(name=f.filename, bytes=f.file_size, sha256=digest(z.read(f))) for f in z.infolist() if f.filename.endswith('.xlsx')]
manifest = json.loads((project / 'docs/requirements/proposals/CR-EQUIPMENT-SCHEDULE-VIEW-20261102/dataset-v2-r2/04-数据版本与来源清单.json').read_text())
assert {f['name']: f['sha256'] for f in rows} == {f['path']: f['sha256'] for f in manifest['files']}
add('meat-v2', v2path.read_bytes(), 'APS肉食品仿真数据_完整V2.0.zip', 'dataset', dict(workspace='APS-Test', path=str(v2path.relative_to(workspace))), True, rows)
original('minute-supplement', 'APS五类查询全量与设备分钟排程CR_设计交付_20261102.zip', '肉食品仿真数据_生产分钟排程补充_20261102.xlsx', 'dataset')
second = workspace / 'upload/肉食品仿真数据_202611_第二用户场景_合并图示版_R2.xlsx'
add('second-user-r2', second.read_bytes(), second.name, 'dataset', dict(workspace='APS-Test', path=str(second.relative_to(workspace))), True)

tracked = [p for p in subprocess.check_output(['git', 'ls-files', '-z'], cwd=project).decode().split('\0') if p]
for number in range(1, 19):
    key = 'uat-' + str(number).zfill(2)
    base = 'sample-data/UAT-' + str(number).zfill(2) + '/'
    paths = sorted(p for p in tracked if p.startswith(base))
    entries = [(p[len(base):], (project / p).read_bytes()) for p in paths]
    files = [dict(name=name, bytes=len(data), sha256=digest(data)) for name, data in entries]
    full = sum(name.startswith('baseline-v0.3/') and name.count('/') == 1 and Path(name).name[:2].isdigit() and name.endswith('.csv') and Path(name).name[:2] != '00' for name, _ in entries)
    stage = sum(name.startswith('baseline-v0.3/本阶段导入数据/') and Path(name).name[:2].isdigit() and name.endswith('.csv') for name, _ in entries)
    assert full == 19 and stage == 19, (key, full, stage)
    asset = add(key, package(entries), 'UAT-' + str(number).zfill(2) + '_完整仿真与参考资料.zip', 'dataset', dict(path=base.rstrip('/')), files=files)
    asset.update(fullInputFiles=full, stageInputFiles=stage)

target = project / 'server/collaboration-validation.generated.mjs'
target.write_text('export const validationManifest = ' + json.dumps(dict(schema=1, assets=assets), ensure_ascii=False, indent=2) + ';\n')
print(json.dumps(dict(assets=len(assets), prototypes=sum(a['kind']=='prototype' for a in assets.values()),
                     uatCases=18, fullCsv=18*19, stageCsv=18*19, privateRawBytesPublished=False)))
