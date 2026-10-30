"""Check deployment ordering and failure handling without calling Docker."""
import os
import shutil
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]

def shell_path(path):
    value = Path(path).resolve().as_posix()
    return '/' + value[0].lower() + value[2:] if os.name == 'nt' else value

@pytest.fixture
def deployment(tmp_path):
    bash = Path('C:/Program Files/Git/bin/bash.exe') if os.name == 'nt' else Path(shutil.which('bash') or '/bin/bash')
    if not bash.exists():
        pytest.skip('Bash is required')
    fake = tmp_path / 'bin'
    fake.mkdir()
    shutil.copyfile(ROOT / 'deploy.sh', tmp_path / 'deploy.sh')
    (tmp_path / '.env.vps').write_text('COOKIE_SECURE=true\n')
    (fake / 'docker').write_text('''#!/usr/bin/env bash
printf '%s|%s\\n' "$CPG_IMAGE_TAG" "$*" >> "$FAKE_LOG"
if [[ "$*" == *' up '* && "$FAIL_UP" == 1 ]]; then exit 1; fi
''', newline='\n')
    (fake / 'id').write_text('#!/usr/bin/env bash\necho 10001\n', newline='\n')
    for file in fake.iterdir():
        file.chmod(0o755)
    log = tmp_path / 'docker.log'
    def run(tag='abc123', fail=False):
        result = subprocess.run([str(bash), '-c', 'export PATH="$TEST_BIN:$PATH"; [[ $(command -v docker) == "$TEST_BIN/docker" ]] || exit 99; source "$TEST_SCRIPT" "$TEST_TAG"'], env={**os.environ, 'TEST_BIN': shell_path(fake), 'TEST_SCRIPT': shell_path(tmp_path / 'deploy.sh'), 'TEST_TAG': tag, 'FAKE_LOG': shell_path(log), 'FAIL_UP': '1' if fail else '0'}, capture_output=True, text=True, timeout=20)
        return result, log.read_text() if log.exists() else ''
    return run

def test_success_waits_before_pruning_only_application_images(deployment):
    result, log = deployment()
    assert result.returncode == 0, result.stderr
    assert log.index('pull app') < log.index('up --detach') < log.index('image prune')
    assert '--wait --wait-timeout 120' in log
    assert 'abc123|compose' in log
    assert 'label=org.opencontainers.image.source=https://github.com/tsiresymila1/checkpoint-configurator' in log
    assert 'volume prune' not in log and 'system prune' not in log

def test_unhealthy_deployment_logs_failure_without_pruning(deployment):
    result, log = deployment(fail=True)
    assert result.returncode != 0
    assert 'logs --tail 100 app' in log
    assert 'image prune' not in log

def test_invalid_tag_rejected_before_docker(deployment):
    result, log = deployment(tag='bad;tag')
    assert result.returncode != 0
    assert 'Invalid image tag' in result.stderr
    assert not log
