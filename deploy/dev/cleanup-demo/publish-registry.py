#!/usr/bin/env python3
"""Publish an isolated canonical lab entry for an actual original Argo workflow."""
import argparse
import json
import pathlib
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('origin_workflow', help='Original CREATE workflow instance name, from Pluto/Argo')
parser.add_argument('--owner', default='group:default/payments', help='Owning/requesting catalog Group')
args = parser.parse_args()
kubectl = str(pathlib.Path.home() / '.local/bin/kubectl')
base = [kubectl, '--context', 'kind-platform', '-n', 'argo-workflows']
result = subprocess.run(base + ['get', 'configmap', 'cleanup-registry', '-o', 'json'], check=True, capture_output=True, text=True)
registry = json.loads(result.stdout)
if registry.get('metadata', {}).get('labels', {}).get('app.kubernetes.io/part-of') != 'pluto-cleanup-demo':
    raise SystemExit('Refusing to change a registry not owned by the local demo')
entry = json.loads(pathlib.Path(__file__).with_name('canonical-entry.json').read_text())
entry['$'] = args.origin_workflow
entry['owner'] = args.owner
# Distinct IDs for each source attempt; the resources are intentionally not cataloged.
suffix = args.origin_workflow[-12:]
entry['request-json']['cleanup-demo-vm']['children']['resource_id'] = 'partial-vm-' + suffix
entry['request-json']['cleanup-demo-dns-a']['resource_id'] = 'partial-a-' + suffix
key = 'canonical-' + args.origin_workflow
patch = {'data': {key: json.dumps(entry)}}
subprocess.run(base + ['patch', 'configmap', 'cleanup-registry', '--type=merge', '-p', json.dumps(patch)], check=True)
print('Published canonical cleanup entry:', key)
