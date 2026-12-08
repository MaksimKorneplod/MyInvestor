# Создание участника школой — GO-41

`POST /api/v1/schools/students` принимает `login`, `email`, `expirationDate`
и требует `Authorization: Bearer <токен школы>`. Полный контракт:
[OpenAPI](./openapi.yaml), операция `createSchoolStudent`.

Школа берётся только из действующей серверной сессии. Токен участника не подходит.
Поля `schoolId`, `school_id`, `password`, баланс и другие неизвестные JSON-поля
отклоняются с `400`. Query-параметры и заголовки не меняют школу.
Логин обрезается по краям, email также приводится к нижнему регистру;
их уникальность проверяется без учёта регистра среди всех участников.

`expirationDate` — обязательная дата `YYYY-MM-DD`, не раньше сегодняшней даты UTC.
Доступ действует включительно до конца этого дня UTC. Дата создания устанавливается
сервером. Участник изначально не заблокирован.

Сервер генерирует пароль из 24 криптографически случайных байтов (192 бита,
32 символа base64url). В PostgreSQL поступает только PBKDF2-HMAC-SHA256 хеш:
600000 итераций и случайная соль 128 бит. Поле `initialPassword` возвращается
только в успешном ответе `201`; ответ имеет `Cache-Control: no-store`.
Школа передаёт email и пароль участнику приватно. Вне локальной разработки
обязателен HTTPS; тела ответов и секреты нельзя записывать в логи.
Пароль подходит для существующего `/api/v1/student/login`. Это обычный начальный
пароль, не одноразовый токен; обязательная смена пароля не реализована.
Повторно получить пароль нельзя. При потере ответа повторный запрос может дать
`409`: восстановление пароля и ключи идемпотентности этот endpoint не поддерживает.

Аккаунт, профиль и баланс создаются в одной транзакции. Используется существующий
триггер `student_create_info`; новая миграция не нужна. До commit репозиторий
проверяет наличие созданного профиля. Начальный баланс — `100000` минимальных
денежных единиц, то есть `1000.00`; streak равен нулю, последняя активность `NULL`,
избранное, позиции портфеля и история сделок пусты.

## Автоматические проверки

Из корня репозитория, при запущенном Docker Desktop:

```bash
go test ./...
go vet ./...
make test-db-up
TEST_DATABASE_URL='postgres://investor_test:investor_test@localhost:5433/myinvestor_test?sslmode=disable' \
  go test -race -count=1 ./...
make test-db-down
```

Без `TEST_DATABASE_URL` интеграционные тесты пропускаются. С ним тесты создают
отдельные схемы в базе с именем, оканчивающимся на `_test`, применяют миграции
и удаляют свои схемы после проверки. Проверяются:

- отсутствие/подделка/истечение/отзыв токена и отказ для токена участника;
- привязка к своей школе, попытки подмены школы в JSON, query и заголовке;
- валидация полей и ограничение параллельного хеширования;
- начальный профиль, баланс, пустые избранное и портфель;
- безопасный хеш и вход участника с выданным паролем;
- дубликаты логина/email, в том числе из другой школы и при конкурентных запросах;
- полный откат при ошибке вставки профиля, отсутствии профиля и ошибке commit.

## Ручная проверка API

Настройте `.env` по README. Примените все миграции и запустите backend
в первом терминале:

```bash
docker compose up -d db
make migrate-up
air
```

Во втором терминале выполните команды ниже (Bash/Zsh, нужны `curl` и `python3`).
Они создают отдельные тестовые аккаунты в локальной базе. Демонстрационный пароль
школы предназначен только для локального запуска.

```bash
API='http://localhost:8080'
CHECK_ID="$(date +%s)"
SCHOOL_EMAIL="school-${CHECK_ID}@example.com"
STUDENT_EMAIL="learner-${CHECK_ID}@example.com"

curl --fail-with-body -sS "$API/api/v1/schools/register" \
  -H 'Content-Type: application/json' \
  -d "{\"login\":\"school-${CHECK_ID}\",\"email\":\"${SCHOOL_EMAIL}\",\"password\":\"Local-school-check-41\"}"

TOKEN=$(curl --fail-with-body -sS "$API/api/v1/schools/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"${SCHOOL_EMAIL}\",\"password\":\"Local-school-check-41\"}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["accessToken"])')

STUDENT_BODY="{\"login\":\"learner-${CHECK_ID}\",\"email\":\"${STUDENT_EMAIL}\",\"expirationDate\":\"2099-12-31\"}"
CREATED=$(curl --fail-with-body -sS "$API/api/v1/schools/students" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "$STUDENT_BODY")
printf '%s\n' "$CREATED" | python3 -m json.tool

STUDENT_LOGIN_BODY=$(printf '%s' "$CREATED" | python3 -c \
  'import json,sys; s=json.load(sys.stdin); print(json.dumps({"email":s["email"],"password":s["initialPassword"]}))')
curl -sS -o /dev/null -w 'Student login: %{http_code}\n' \
  "$API/api/v1/student/login" -H 'Content-Type: application/json' -d "$STUDENT_LOGIN_BODY"

curl -sS -o /dev/null -w 'Without token: %{http_code}\n' \
  "$API/api/v1/schools/students" -H 'Content-Type: application/json' -d "$STUDENT_BODY"

curl -sS -o /dev/null -w 'Duplicate: %{http_code}\n' \
  "$API/api/v1/schools/students" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "$STUDENT_BODY"

SPOOF_BODY=$(printf '%s' "$STUDENT_BODY" | python3 -c \
  'import json,sys; s=json.load(sys.stdin); s["schoolId"]="00000000-0000-0000-0000-000000000000"; print(json.dumps(s))')
curl -sS -o /dev/null -w 'School override: %{http_code}\n' \
  "$API/api/v1/schools/students" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "$SPOOF_BODY"

curl --fail-with-body -sS "$API/api/v1/schools/students" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool

unset TOKEN CREATED STUDENT_LOGIN_BODY
```

В созданном аккаунте должны быть `schoolId` вашей школы,
`balanceMinorUnits: 100000` и `initialPassword` длиной 32 символа.
Ожидаемые коды последующих проверок: вход `200`, запрос без токена `401`,
дубликат `409`, подмена школы `400`. Новый участник также появится в существующем
списке кабинета школы после его обновления. Форма создания в интерфейс не добавляется
в рамках этой серверной задачи.
