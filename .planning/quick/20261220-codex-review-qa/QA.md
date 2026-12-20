# QA · проверка поведения codex-review

**PASS в пределах изолированных проверок.** 20 декабря 2026 года отдельный субагент [qa](../../../.codex/agents/qa.toml) на `gpt-6.1-terra` проверил валидатор по [пяти критериям](PLAN.md). Версии обоих файлов зафиксированы в задании.

## Результаты

Из корня проекта агент выполнил команду

```bash
python3 -B -m unittest discover -s .github/scripts -p test_codex_review.py -v
```

Все три метода [штатного набора](../../../.github/scripts/test_codex_review.py) прошли с кодом выхода 0. Дополнительно агент проверил синтетические сводки и ответы API в памяти.

| Критерий | Сценарий | Ожидание | Результат |
|---|---|---|---|
| 1 | Актуальное завершённое ревью, нерешённых замечаний нет | `success` | `success` |
| 2 | Нет сводки, неверный ID или неверный логин при правильном ID | `pending` | `pending` |
| 2 | Другой SHA или ревью в процессе | `pending` | `pending` |
| 3 | Статус `failed` или нерешённые замечания | `failure` | `failure` |
| 4 | Две сводки либо повреждённый JSON | `error` | `error` |
| 4 | Поле `has_unresolved_findings` отсутствует, равно `null` или числу 0 | `error` | `error` |
| 5 | Один PR проверен, второй без сводки | `pending` | `pending` |
| 5 | Один PR проверен, во втором остались замечания | `failure` | `failure` |
| 5 | Для каждого PR успешная сводка находится на второй странице | `success` | `success` |

## Проверка замечания reviewer

Для двух PR с общим SHA агент подтвердил [зависимость от порядка](REVIEW.md). Приоритет между блокирующими состояниями в задании не определён. Для приёмки важно, что ни одна комбинация не возвращает `success`.

| Первый PR | Второй PR | Общий статус |
|---|---|---|
| `pending` | `failure` | `pending` |
| `failure` | `pending` | `failure` |
| `pending` | `error` | `pending` |
| `error` | `pending` | `error` |

Воспроизведение на синтетических данных из корня проекта

```bash
python3 -B - <<'PY'
import sys
from unittest.mock import patch

sys.path.insert(0, ".github/scripts")
from codex_review import check_head
from test_codex_review import SHA, summary

pending = [[]]
for value in (True, None):
    blocked = [[summary(has_unresolved_findings=value)]]
    for pages in ((pending, blocked), (blocked, pending)):
        with patch("codex_review.api", side_effect=pages):
            status, message = check_head("owner/repo", SHA, [1, 2])
            print(status, message)
            assert status != "success"
PY
```

**Границы проверки.** Состояние после устранения замечаний имитировалось значением `false`. Переход между состояниями в GitHub, реальная пагинация, публикация статуса и запуск workflow в эту проверку не входили. Сборка приложения не запускалась.
