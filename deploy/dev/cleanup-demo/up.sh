#!/usr/bin/env bash
# Add an isolated local demo without replacing the catalog or applying stashed work.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
cd "$REPO_ROOT"
kubectl --context kind-platform apply -f deploy/dev/cleanup-demo/workflow.yaml
# Refuse to overwrite a ConfigMap that was not created by this demo.
if kubectl --context kind-platform -n argo-workflows get cm cleanup-registry >/dev/null 2>&1; then
  LABEL="$(kubectl --context kind-platform -n argo-workflows get cm cleanup-registry -o jsonpath='{.metadata.labels.app\.kubernetes\.io/part-of}')"
  if [ "$LABEL" != pluto-cleanup-demo ]; then
    echo 'Existing cleanup-registry is not the demo; leaving it untouched.' >&2
    exit 1
  fi
fi
kubectl --context kind-platform apply -f deploy/dev/cleanup-demo/registry.yaml
python3 - <<'PY'
import base64, json, pathlib, urllib.request, urllib.error
base='http://localhost:3001/api/v1/repos/platform/catalog/contents/'
auth='Basic '+base64.b64encode(b'platform:platform').decode()
def request(path, method='GET', payload=None):
    req=urllib.request.Request(base+path,method=method,headers={'Authorization':auth,'Content-Type':'application/json'},data=json.dumps(payload).encode() if payload is not None else None)
    with urllib.request.urlopen(req) as response: return json.load(response)
def save(path, content):
    try: old=request(path)
    except urllib.error.HTTPError as exc:
        if exc.code != 404: raise
        old=None
    if old and base64.b64decode(old['content']).decode()==content: return
    data={'message':'Add isolated Pluto cleanup demo','content':base64.b64encode(content.encode()).decode(),'branch':'main'}
    if old: data['sha']=old['sha']
    request(path,'PUT' if old else 'POST',data)
for name in ['parent-data.json','batch-vm-data.json','batch-a-data.json','project-vm-data.json','project-a-data.json','catalog-info.yaml']:
    save('cleanup-demo/'+name, pathlib.Path('deploy/dev/cleanup-demo/'+name).read_text())
root=request('catalog-info.yaml')
content=base64.b64decode(root['content']).decode()
target='    - ./cleanup-demo/catalog-info.yaml'
if target not in content:
    lines=content.splitlines()
    for i,line in enumerate(lines):
        if line.strip()=='targets:':
            lines.insert(i+1,target);break
    else: raise RuntimeError('Catalog root has no Location targets')
    save('catalog-info.yaml','\n'.join(lines)+'\n')
print('Added demo entity and linked data to local Gitea; existing catalog entries preserved.')
PY
