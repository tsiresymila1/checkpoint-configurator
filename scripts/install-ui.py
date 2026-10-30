"""Copy official shadcn/ui registry sources into this existing Vite project."""
import json
import urllib.request
from pathlib import Path

base='https://ui.shadcn.com/r/styles/new-york-v4/'
out=Path('src/components/ui');out.mkdir(parents=True,exist_ok=True)
deps=set()
for component in ('button','input','textarea','tabs','dialog','badge','tooltip'):
    data=json.load(urllib.request.urlopen(base+component+'.json',timeout=30))
    deps.update(data.get('dependencies',[]))
    for file in data['files']:
        if file['path'].endswith('.tsx'):
            content=file['content'].replace('from "cn"','from "@/lib/utils"').replace('@/registry/new-york-v4/ui/','@/components/ui/')
            (out/Path(file['path']).name).write_text(content,encoding='utf-8')
    print('Installed shadcn/ui',component)
package=Path('package.json');data=json.loads(package.read_text())
data['dependencies'].pop('cn',None)
for dep in deps-{'cn'}: data['dependencies'][dep]='latest'
for dep in ('clsx','tailwind-merge','class-variance-authority'):data['dependencies'][dep]='latest'
package.write_text(json.dumps(data,indent=2)+'\n')
print('Dependencies:',', '.join(sorted(deps)))
