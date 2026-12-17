"""Validate the independent review for the checked-out PR head."""

import re
import subprocess
import sys
from pathlib import Path


def check_review(number: int) -> None:
    report = Path(f"docs/ai-reviews/pr-{number}.md")
    if not report.is_file() or report.resolve() != report.absolute():
        raise ValueError(f"Нет обычного файла отчёта {report}. Запустите независимое ревью.")

    text = report.read_text(encoding="utf-8")

    def field(name: str) -> str:
        values = re.findall(rf"^{name}:[ \t]*(.*)$", text, re.MULTILINE)
        if len(values) != 1:
            raise ValueError(f"В {report} нужна ровно одна строка {name}:")
        return values[0].strip()

    if field("PR") != str(number):
        raise ValueError(f"Номер в {report} не соответствует PR #{number}.")
    decision = field("Decision")
    if decision == "CHANGES_REQUESTED":
        raise ValueError(f"Ревьюер запросил исправления. См. {report}.")
    if decision != "APPROVED":
        raise ValueError("Допустимые решения: APPROVED или CHANGES_REQUESTED.")

    commit = field("Reviewed-SHA")
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Reviewed-SHA должен содержать полный SHA проверенного коммита.")
    if subprocess.run(["git", "merge-base", "--is-ancestor", commit, "HEAD"]).returncode:
        raise ValueError("Проверенный коммит отсутствует в истории ветки PR.")

    # Adding the report itself must not invalidate the reviewed snapshot.
    diff = subprocess.run([
        "git", "diff", "--quiet", "--ignore-submodules=none", commit, "HEAD",
        "--", ".", f":(exclude){report}",
    ])
    if diff.returncode == 1:
        raise ValueError("Отчёт устарел. После ревью изменились файлы PR. Повторите ревью.")
    diff.check_returncode()
    print(f"PR #{number} · APPROVED · {commit} · {report}")


if __name__ == "__main__":
    try:
        check_review(int(sys.argv[1]))
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"::error::AI review: {error}")
