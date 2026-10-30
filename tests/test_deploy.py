"""Exercise the deployment script with a fake Docker CLI; no real deployment."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "ghcr.io/tsiresymila1/checkpoint-configurator@sha256:" + "a" * 64
OLD_IMAGE = "ghcr.io/tsiresymila1/checkpoint-configurator@sha256:" + "b" * 64


def shell_path(path):
    text = Path(path).resolve().as_posix()
    return "/" + text[0].lower() + text[2:] if os.name == "nt" else text


@pytest.fixture
def deployment(tmp_path):
    bash = (
        Path("C:/Program Files/Git/bin/bash.exe")
        if os.name == "nt"
        else Path(shutil.which("bash") or "/bin/bash")
    )
    if not bash.exists():
        pytest.skip("Bash is required for deployment-script tests")
    root = tmp_path / "app"
    release = root / "release-test"
    previous = root / "release-previous"
    fake = tmp_path / "bin"
    for directory in [release, previous, fake]:
        directory.mkdir(parents=True, exist_ok=True)
    (root / ".env").write_text("DOMAIN=studio.example.com\n")
    (root / "current-release").write_text(shell_path(previous) + "\n")
    (root / "current-image").write_text(OLD_IMAGE + "\n")
    for directory in [release, previous]:
        (directory / "compose.yaml").write_text("services: {}\n")
    shutil.copyfile(ROOT / "deploy" / "deploy.sh", release / "deploy.sh")
    docker = fake / "docker"
    docker.write_text(
        """#!/usr/bin/env bash
set -eu
printf '%s|%s\\n' "${APP_IMAGE:-}" "$*" >> "$FAKE_LOG"
if [[ "$1" == login ]]; then cat >/dev/null; exit 0; fi
if [[ "$1" == inspect ]]; then printf '%s\\n' "$OLD_IMAGE"; exit 0; fi
if [[ "$1" == compose && "$*" == *' ps --quiet app' ]]; then echo old-container; exit 0; fi
if [[ "$1" == compose && "$*" == *' up '* && "${APP_IMAGE:-}" == "$NEW_IMAGE" && "${FAIL_UP:-0}" == 1 ]]; then exit 1; fi
exit 0
""",
        encoding="utf-8",
        newline="\n",
    )
    flock = fake / "flock"
    flock.write_text("#!/usr/bin/env bash\nexit 0\n", encoding="utf-8", newline="\n")
    docker.chmod(0o755)
    flock.chmod(0o755)
    log = tmp_path / "docker.log"
    env = {
        **os.environ,
        "PATH": str(fake) + os.pathsep + os.environ["PATH"],
        "FAKE_LOG": shell_path(log),
        "OLD_IMAGE": OLD_IMAGE,
        "NEW_IMAGE": IMAGE,
    }
    return bash, root, release, env, log


def run_deployment(config, fail=False):
    bash, root, release, env, log = config
    result = subprocess.run(
        [
            str(bash),
            shell_path(release / "deploy.sh"),
            shell_path(root),
            IMAGE,
            "test-user",
            "https://github.com/tsiresymila1/checkpoint-configurator",
        ],
        input="test-token\n",
        text=True,
        capture_output=True,
        env={**env, "FAIL_UP": "1" if fail else "0"},
        timeout=20,
    )
    return result, log.read_text()


def test_healthy_deploy_backs_up_before_replacing_and_prunes_only_application_images(
    deployment,
):
    result, log = run_deployment(deployment)
    assert result.returncode == 0, result.stderr
    assert (
        log.index("exec old-container python")
        < log.index(" up --detach")
        < log.index("image prune")
    )
    assert (
        "label=org.opencontainers.image.source=https://github.com/tsiresymila1/checkpoint-configurator"
        in log
    )
    assert "system prune" not in log and "volume prune" not in log
    assert "test-token" not in log
    _, root, release, _, _ = deployment
    assert (root / "current-image").read_text().strip() == IMAGE
    assert (root / "previous-image").read_text().strip() == OLD_IMAGE


def test_failed_health_check_restores_previous_image_without_pruning_or_advancing_release(
    deployment,
):
    result, log = run_deployment(deployment, fail=True)
    assert result.returncode != 0
    assert OLD_IMAGE + "|compose" in log
    assert "image prune" not in log
    assert (deployment[1] / "current-image").read_text().strip() == OLD_IMAGE
    assert (
        (deployment[1] / "current-release")
        .read_text()
        .strip()
        .endswith("/release-previous")
    )


def test_ci_ssh_uses_remote_home_pinned_host_keys_and_stdin_for_token(deployment):
    bash, root, release, env, log = deployment
    fake = root.parent / "bin"
    ssh = fake / "ssh"
    ssh.write_text(
        '#!/usr/bin/env bash\nset -eu\nprintf \'%s\\n\' "$*" >> "$FAKE_LOG"\nlast="${!#}"\nif [[ "$last" == \'printf "%s" "$HOME"\' ]]; then printf /home/cicd; fi\nif [[ "$last" == *\'/deploy.sh\'* ]]; then cat > "$TOKEN_LOG"; fi\n',
        encoding="utf-8",
        newline="\n",
    )
    scp = fake / "scp"
    scp.write_text(
        '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$FAKE_LOG"\n',
        encoding="utf-8",
        newline="\n",
    )
    ssh.chmod(0o755)
    scp.chmod(0o755)
    token_log = root.parent / "stdin.log"
    result = subprocess.run(
        [
            str(bash),
            "-c",
            'export PATH="$TEST_BIN:$PATH"; [[ $(command -v ssh) == "$TEST_BIN/ssh" ]] || exit 99; source "$TEST_SCRIPT"',
        ],
        cwd=ROOT,
        env={
            **env,
            "TEST_BIN": shell_path(fake),
            "TEST_SCRIPT": shell_path(ROOT / "deploy" / "ci-deploy.sh"),
            "TOKEN_LOG": shell_path(token_log),
            "SSH_HOST": "169.58.121.243",
            "SSH_USER": "cicd",
            "SSH_PRIVATE_KEY": "test-key",
            "SSH_KNOWN_HOSTS": "test-known-host",
            "IMAGE": IMAGE,
            "GHCR_TOKEN": "test-registry-token",
            "GHCR_USER": "test-user",
            "SOURCE_URL": "https://github.com/tsiresymila1/checkpoint-configurator",
            "DEPLOY_DIR": "apps/cpg-studio",
            "GITHUB_SHA": "c" * 40,
            "GITHUB_RUN_ID": "123",
            "GITHUB_RUN_ATTEMPT": "1",
        },
        capture_output=True,
        text=True,
        timeout=20,
    )
    assert result.returncode == 0, result.stderr
    calls = log.read_text()
    assert "/home/cicd/apps/cpg-studio/release-" in calls
    assert "StrictHostKeyChecking=yes" in calls
    assert "test-registry-token" not in calls
    assert token_log.read_text() == "test-registry-token\n"
