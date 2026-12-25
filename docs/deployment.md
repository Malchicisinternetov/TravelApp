# Деплой на Ubuntu через GitHub Actions

После успешных unit-, внутрисервисных и мультисервисных тестов push в основную
ветку собирает восемь образов, публикует их в GHCR и обновляет сервер по SSH.
Задача `package-java` один раз собирает все Java JAR с Maven-кэшем CI и сохраняет
отдельный artifact для каждого сервиса. `publish-images` скачивает только JAR
своего сервиса и использует target `ci` его Dockerfile: Maven внутри этих
Docker-сборок не запускается. Обычная сборка через Compose по-прежнему собирает
сервис из исходников, используя последний target Dockerfile.
Pull request и ручной запуск тестового workflow ничего не деплоят.
До установки repository variable `CD_ENABLED=true` публикация и деплой выключены.

Нужны Docker Engine, актуальный Compose v2 с поддержкой `!reset`, bash, flock,
пользователь `deploy` с доступом к Docker и SSH-ключ без пароля, предназначенный
для CD. Архитектуру сервера проверьте через `uname -m`: `x86_64` соответствует
`linux/amd64`, `aarch64` — `linux/arm64`.

## 1. Файл окружения на сервере

Структура каталога:

```text
/opt/travelapp/
  .env                      # production-секреты, владелец deploy, права 600
  app/
    releases/<версия>/      # два Compose-файла и deploy.sh
    current-release        # последний успешно проверенный релиз
    previous-release       # предыдущий успешный релиз
```

Склонировать репозиторий на сервер не нужно. Если `.env` ещё не подготовлен,
создайте его по [.env.example](../.env.example): в локальном WSL из каталога
репозитория скопируйте шаблон в `../.env`, заполните и передайте на сервер:

```sh
cp -n .env.example ../.env
nano ../.env
chmod 600 ../.env
scp -i ~/.ssh/travelapp_cd ../.env deploy@SERVER_IP:/opt/travelapp/.env
ssh -i ~/.ssh/travelapp_cd deploy@SERVER_IP 'chmod 600 /opt/travelapp/.env'
```

Замените `SERVER_IP` адресом сервера. Для нестандартного SSH-порта у `ssh`
используется `-p`, у `scp` — `-P`.

Для каждого из трёх секретов и каждого пароля БД сгенерируйте отдельное значение:

```sh
openssl rand -hex 32
```

Не меняйте пароли уже инициализированных БД только редактированием `.env`:
PostgreSQL применяет эти переменные при первом создании хранилища.
Для Telegram укажите настоящий токен, имя бота и включите
`BOT_ENABLED=true`, `NOTIFICATIONS_ENABLED=true`; иначе оставьте оба `false`.

Для сайта по HTTPS выставьте `WEB_SESSION_SECURE=true`.
Для первого теста через HTTP и SSH-туннель оставьте `false`, как в шаблоне.

## 2. Доступ сервера к GHCR

Создайте GitHub **personal access token (classic)** с правом `read:packages`.
Его владелец должен иметь доступ к пакетам проекта. Под пользователем `deploy`
один раз выполните на сервере:

```bash
umask 077
read -rp 'GitHub login: ' GHCR_USER
read -rsp 'GitHub token (read:packages): ' GHCR_TOKEN
printf '\n'
printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin
unset GHCR_TOKEN
```

Команду выполняйте в SSH-сеансе `deploy`, без `sudo docker login`: Docker должен
сохранить авторизацию именно для этого пользователя. Токен не нужен в `.env`
и в GitHub Secrets: публикация в Actions использует встроенный `GITHUB_TOKEN`.
Публичные пакеты можно скачивать без входа.
Подробнее: [аутентификация в GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry).

## 3. SSH-проверка сервера

В доверенном сеансе сервера получите его публичный host key и fingerprint:

```sh
cat /etc/ssh/ssh_host_ed25519_key.pub
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Для `DEPLOY_KNOWN_HOSTS` нужна строка формата:

```text
SERVER_IP ssh-ed25519 AAAAC3...полный_публичный_ключ_сервера...
```

Используйте тот же IP/hostname, который зададите в `DEPLOY_HOST`.
Для порта, отличного от 22: `[SERVER_IP]:PORT ssh-ed25519 AAAAC3...`.
Это публичный ключ **сервера**, он отличается от вашего `travelapp_cd.pub`.
Автоматический деплой использует `StrictHostKeyChecking=yes`.

## 4. Настройки GitHub

В репозитории откройте **Settings → Environments → New environment**,
создайте `production`. В **Environment secrets** добавьте:

| Secret | Значение |
| --- | --- |
| `DEPLOY_HOST` | IPv4 или DNS-имя сервера |
| `DEPLOY_SSH_KEY` | Полное содержимое приватного `~/.ssh/travelapp_cd`, включая BEGIN/END |
| `DEPLOY_KNOWN_HOSTS` | Строка из предыдущего пункта |

Приватный ключ вставляется только в GitHub Secret, его не нужно присылать в чат.
Деплой подключается пользователем `deploy` и использует `/opt/travelapp/app`.
Если SSH работает на другом порту, в **Environment variables** задайте
`DEPLOY_PORT`, по умолчанию используется `22`.

В **Settings → Secrets and variables → Actions → Variables** добавьте
**repository variables**:

| Variable | Значение |
| --- | --- |
| `CD_ENABLED` | `true`, когда сервер и Secrets готовы |
| `DEPLOY_PLATFORM` | Необязательно: `linux/amd64` по умолчанию, либо `linux/arm64` |
| `VITE_TELEGRAM_BOT_USERNAME` | Имя Telegram-бота без `@`, если он используется |

`CD_ENABLED` и имя бота должны быть именно repository variables: они нужны
задаче сборки, у которой нет environment `production`.
Имя бота в серверном `.env` не меняет уже собранный frontend.

В настройках Actions должна быть разрешена работа используемых actions и
публикация пакетов. Workflow сам запрашивает `packages: write` только для
задачи сборки. Если ограничиваете deployment branches окружения `production`,
выберите основную ветку, указанную в настройках репозитория как Default branch.

## 5. Первый запуск

Отправьте изменения в основную ветку. В **Actions → Tests** должны последовательно
завершиться проверки, `package-java`, восемь сборок `publish-images`, затем `deploy`.
Если включили `CD_ENABLED` после завершения workflow, сделайте новый push.
Повторный запуск push-workflow также подходит; `Run workflow` запускает только тесты.
Если повторяете только упавшую задачу публикации, её JAR-artifact должен ещё
храниться в Actions (срок — 7 дней). После истечения срока запустите весь workflow
заново, чтобы повторилась `package-java`.

Образы имеют адрес `ghcr.io/<owner>/<repo>/<service>:<commit>-<run>`.
Новый workflow получает новую версию; повторный запуск упавших задач сохраняет
её, чтобы уже собранные образы остальных сервисов оставались доступны.
Сервер сначала скачивает все
образы приложений, затем обновляет контейнеры и ждёт healthchecks, проверяет
frontend и ответ реального API авторизации. Только после этого сохраняет
`current-release`. Отставший от текущей основной ветки workflow пропускает деплой.

На сервере доступны только локальный порт сайта `127.0.0.1:8080` и отдельно
настроенный SSH. Для первоначальной проверки откройте туннель из локального WSL:

```sh
ssh -i ~/.ssh/travelapp_cd -N -L 8080:127.0.0.1:8080 deploy@SERVER_IP
```

Пока команда работает, откройте `http://localhost:8080`.
Для доступа пользователей из интернета нужен домен и HTTPS reverse proxy
на сервере, направляющий запросы в `http://127.0.0.1:8080`.
После настройки HTTPS включите `WEB_SESSION_SECURE=true` и выполните новый деплой.

## Диагностика и откат

Под пользователем `deploy` на сервере:

```bash
read -r IMAGE_PREFIX IMAGE_TAG < /opt/travelapp/app/current-release
export IMAGE_PREFIX IMAGE_TAG
docker compose --project-name travelapp --project-directory /opt/travelapp/app \
  --env-file /opt/travelapp/.env \
  -f "/opt/travelapp/app/releases/$IMAGE_TAG/compose.yaml" \
  -f "/opt/travelapp/app/releases/$IMAGE_TAG/compose.production.yaml" ps
```

Для логов замените `ps` на `logs --tail 100 userservice` или имя другого сервиса.
Если первый запуск упал, `current-release` ещё нет: возьмите версию из лога
Actions и явно задайте `IMAGE_PREFIX` и `IMAGE_TAG`.

При ошибке workflow завершается с ошибкой. Скачивание образов не останавливает
текущую версию. Ошибка при обновлении контейнеров может оставить частично
обновлённый стек; автоматического отката нет. Во время обычного обновления
возможен короткий перерыв в работе сайта и бота.

Чтобы вернуться к последней успешно проверенной версии после неудачного деплоя:

```bash
read -r IMAGE_PREFIX IMAGE_TAG < /opt/travelapp/app/current-release
bash "/opt/travelapp/app/releases/$IMAGE_TAG/deploy.sh" \
  /opt/travelapp/app "$IMAGE_PREFIX" "$IMAGE_TAG"
```

Для отката успешно завершившегося обновления прочитайте `previous-release`
вместо `current-release`. Тот же lock защищает от одновременного ручного
и автоматического деплоя.

Текущая конфигурация использует `spring.jpa.hibernate.ddl-auto=update`.
Откат образов не отменяет изменения схемы БД: перед изменениями схемы нужны
резервная копия и проверка совместимости. Скрипт не удаляет volumes,
старые релизы и образы; не запускайте на сервере `docker compose down -v`.
Compose project всегда называется `travelapp`, чтобы сохранялись существующие
PostgreSQL, Redis, Kafka и состояние бота.

Ошибка Maven `HTTP 429` означает ограничение скачиваний со стороны Maven Central.
При публикации образы больше не скачивают одни и те же Maven-зависимости
на семи отдельных runner. Если ограничение затронет саму задачу `package-java`
или тесты, дождитесь снятия ограничения и повторите запуск, сохранив Maven-кэш.
Кэш слоёв Docker и `RUN --mount=type=cache` не заменяют Maven-кэш между runner:
BuildKit не экспортирует содержимое cache mounts в GHA по умолчанию.
Справка: [Sonatype о 429](https://central.sonatype.org/faq/429-error/),
[Docker о cache mounts в Actions](https://docs.docker.com/build/ci/github-actions/cache/#cache-mounts).

## Приватный сайт: ссылки-приглашения

Этот режим даёт доступ к страницам и API сайта только браузерам, принявшим
одноразовое приглашение. Он не использует IP-списки, дополнительный пароль,
SSH-ключи гостей или VPN-клиенты. Обычная регистрация/вход в аккаунт и права
участников поездок остаются отдельной проверкой.

В `/opt/travelapp/.env` установите и выполните новый деплой:

```dotenv
FRONTEND_PORT=8081
SITE_ACCESS_ENABLED=true
SITE_ACCESS_TTL_SECONDS=604800
```

Redis должен быть включён. По умолчанию браузер допускается на 7 дней, допустим
срок от часа до 30 дней. Cookie имеет `HttpOnly`, `SameSite=Lax` и флаг `Secure`,
когда `WEB_SESSION_SECURE=true`.

После успешного деплоя проверьте на сервере:

```sh
curl -I http://127.0.0.1:8081/
curl -I http://127.0.0.1:8081/invite
```

Первая команда должна вернуть `403`, вторая — `200`. Только после этой проверки
уберите ранее добавленный `deny all;` из **серверного** Nginx
(`/etc/nginx/conf.d/travelapp.conf`), сохранив `proxy_pass http://127.0.0.1:8081`.
Примените `sudo nginx -t && sudo systemctl reload nginx`.
Публичные запросы теперь проверяет Nginx внутри frontend-контейнера;
серверный `deny all` блокировал бы также вход по приглашению.

На сервере под пользователем `deploy` создайте ссылку:

```sh
bash /opt/travelapp/app/site-access.sh create https://YOUR_SITE
```

`YOUR_SITE` — реальный адрес сайта, в том числе IP с настроенным HTTPS.
Для локальной проверки через SSH-туннель можно использовать
`http://127.0.0.1:18081`. Ссылка будет иметь вид `/invite#<секретный-код>`.
Передайте гостю всю строку `Link`. Он открывает её, нажимает **Принять приглашение**
и затем пользуется сайтом в этом браузере. Предпросмотр ссылки мессенджером
приглашение не использует. Код из URL находится в fragment и не попадает
в GET-запросы и стандартный access log.

Неиспользованная ссылка действительна 24 часа. Можно указать срок в секундах
третьим аргументом, например `create https://YOUR_SITE 3600`.
Приглашение допускает один новый браузер. Для другого устройства или инкогнито
нужна новая ссылка. Если уже допущенный браузер откроет другую ссылку,
она не будет использована.

Сохраните выданный `Invitation ID`. Чтобы отозвать ссылку и доступ принявшего её
браузера, выполните:

```sh
bash /opt/travelapp/app/site-access.sh revoke INVITATION_ID
```

Отзыв действует со следующего запроса. Для возврата доступа создайте новую
ссылку. В Redis хранятся хеши кодов и cookie с TTL; при недоступности Redis сайт
остаётся закрытым. Перезапуск контейнеров сохраняет допуски через Redis volume.
Публичного API создания приглашений нет: ими управляет оператор через SSH.
Перед откатом на старый релиз, в котором ещё нет этой проверки, закройте
публичный маршрут серверного Nginx через `deny all;`. Старые образы не умеют
проверять приглашения, даже если в `.env` осталось `SITE_ACCESS_ENABLED=true`.

Для передачи настоящего доступа по интернету нужен **HTTPS**. На HTTP ссылка,
cookie и пароли не защищены от перехвата. Настройте TLS на внешнем Nginx,
выставьте `WEB_SESSION_SECURE=true` и повторите деплой. Владелец ещё не принятой
ссылки может передать её другому человеку, поэтому выдавайте отдельную ссылку
каждому гостю. Обычная авторизация аккаунтов продолжает защищать данные поездок.
Собственный домен для HTTPS не обязателен: Let's Encrypt поддерживает
[сертификаты для публичных IP](https://letsencrypt.org/2026/03/11/shorter-certs-certbot).
Такие сертификаты короткоживущие и требуют автоматического обновления.

## Проверки конфигурации локально

В WSL/Linux, без production-секретов и без запуска контейнеров:

```sh
python3 -m unittest discover -s tests/deployment -v
export IMAGE_PREFIX=ghcr.io/example/travelapp
export IMAGE_TAG=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1
docker compose --env-file .env.example -f compose.yaml -f compose.production.yaml \
  config --format json > /tmp/travelapp-production-compose.json
python3 tests/deployment/check_compose.py /tmp/travelapp-production-compose.json
```
