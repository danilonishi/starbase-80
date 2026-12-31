#!/bin/bash

nginx_pid=""
server_pid=""

stop_services() {
    if [ -n "$nginx_pid" ] && kill -0 "$nginx_pid" 2>/dev/null; then
        kill -QUIT "$nginx_pid" 2>/dev/null
    fi
    if [ -n "$server_pid" ] && kill -0 "$server_pid" 2>/dev/null; then
        kill -TERM "$server_pid" 2>/dev/null
    fi
    if [ -n "$nginx_pid" ]; then wait "$nginx_pid" 2>/dev/null || true; fi
    if [ -n "$server_pid" ]; then wait "$server_pid" 2>/dev/null || true; fi
}

cleanup() {
    echo "Received shutdown signal, stopping Starbase services..."
    stop_services
    exit 0
}

# Set up signal traps
trap cleanup TERM INT QUIT

# Escape a value for safe use as the replacement side of a sed s/// substitution
# (all commands below use / as the delimiter, and & has special meaning in the
# replacement text), so free-form values like TITLE or LOGO can't break the build.
escape_sed_replacement() {
	printf '%s' "$1" | sed -e 's/[\&/]/\\&/g'
}

TITLE=$(escape_sed_replacement "${TITLE}")
LOGO=$(escape_sed_replacement "${LOGO}")

# HTML replacement
sed -i -e 's/Homelab/'"${TITLE}"'/g' /app/index.html
sed -i -e 's/https:\/\/cdn\.jsdelivr\.net\/gh\/selfhst\/icons\/png\/homepage\.png/'"${LOGO}"'/g' /app/index.html

# TypeScript replacement
sed -i -e 's/PAGETITLE = "Homelab"/PAGETITLE = "'"${TITLE}"'"/g' /app/src/variables.ts
sed -i -e 's/PAGEICON = "https:\/\/cdn\.jsdelivr\.net\/gh\/selfhst\/icons\/png\/homepage\.png"/PAGEICON = "'"${LOGO}"'"/g' /app/src/variables.ts
sed -i -e 's/SHOWHEADER = true/SHOWHEADER = '"${HEADER}"'/g' /app/src/variables.ts
sed -i -e 's/SHOWHEADERLINE = true/SHOWHEADERLINE = '"${HEADERLINE}"'/g' /app/src/variables.ts
sed -i -e 's/SHOWHEADERTOP = false/SHOWHEADERTOP = '"${HEADERTOP}"'/g' /app/src/variables.ts
sed -i -e 's/CATEGORIES = "normal"/CATEGORIES = "'"${CATEGORIES}"'"/g' /app/src/variables.ts
sed -i -e 's/NEWWINDOW = true/NEWWINDOW = '"${NEWWINDOW}"'/g' /app/src/variables.ts
sed -i -e 's/THEME = "auto"/THEME = "'"${THEME}"'"/g' /app/src/variables.ts

# CSS replacement
# Tailwind v4 removed the theme(colors.x.y) function. Translate any legacy
# theme(colors.x.y) color values (built-in defaults or user-supplied) into the
# v4 var(--color-x-y) equivalent so existing configs keep working. Hex codes and
# already-migrated var(...) values pass through unchanged.
translate_color() {
	printf '%s' "$1" | sed -E \
		-e 's/theme\(colors\.([a-zA-Z]+)\.([0-9]+)\)/var(--color-\1-\2)/g' \
		-e 's/theme\(colors\.([a-zA-Z]+)\)/var(--color-\1)/g'
}

BGCOLOR=$(escape_sed_replacement "$(translate_color "${BGCOLOR}")")
BGCOLORDARK=$(escape_sed_replacement "$(translate_color "${BGCOLORDARK}")")
CATEGORYBUBBLECOLORLIGHT=$(escape_sed_replacement "$(translate_color "${CATEGORYBUBBLECOLORLIGHT}")")
CATEGORYBUBBLECOLORDARK=$(escape_sed_replacement "$(translate_color "${CATEGORYBUBBLECOLORDARK}")")

sed -i -e 's/background-color: var(--color-slate-50)/background-color: '"${BGCOLOR}"'/g' /app/src/tailwind.css
sed -i -e 's/background-color: var(--color-gray-950)/background-color: '"${BGCOLORDARK}"'/g' /app/src/tailwind.css
sed -i -e 's/background-color: var(--color-white)\; \/\* category light \*\//background-color: '"${CATEGORYBUBBLECOLORLIGHT}"\;'/g' /app/src/tailwind.css
sed -i -e 's/background-color: var(--color-black)\; \/\* category dark \*\//background-color: '"${CATEGORYBUBBLECOLORDARK}"\;'/g' /app/src/tailwind.css

# Light/dark theme
if [ "$THEME" = "dark" ]; then sed -i -e 's/darkMode: "media"/darkMode: "selector"/g' /app/tailwind.config.mjs; fi
if [ "$THEME" = "dark" ]; then sed -i -e 's/<html class="auto"/<html class="dark"/' /app/index.html; fi
if [ "$THEME" = "light" ]; then sed -i -e 's/darkMode: "media"/darkMode: "selector"/g' /app/tailwind.config.mjs; fi
if [ "$THEME" = "light" ]; then sed -i -e 's/<html class="auto"/<html class="light"/' /app/index.html; fi

# Hover effect
if [ "$HOVER" = "underline" ]; then sed -i -e 's/@apply no-underline;/@apply underline;/g' /app/src/tailwind.css; fi

# Validate the config files before building. If a config file contains invalid
# JSON, tsc fails with a cryptic error and nginx would otherwise start anyway,
# serving a 403. Fail loudly and stop the container instead.
validate_config() {
	config_file="$1"

	# Skip files that don't exist (the legacy config is optional)
	if [ ! -f "$config_file" ]; then
		return 0
	fi

	if ! node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$config_file" 2>/tmp/config-error; then
		echo "========================================================================"
		echo "ERROR: $config_file is not valid JSON."
		echo ""
		sed 's/^/  /' /tmp/config-error
		echo ""
		echo "Please fix the formatting of your config file and restart the container."
		echo "A common mistake is a missing comma or curly brace."
		echo "========================================================================"
		exit 1
	fi
}

validate_config /app/src/config.json
validate_config /app/src/config/config.json

# Build the application
echo "Building application..."
if ! npm run build; then
	echo "========================================================================"
	echo "ERROR: The build failed. The container will stop instead of serving a"
	echo "broken page. Check the build output above for details."
	echo "========================================================================"
	exit 1
fi

echo "Starting Starbase application server..."
node /app/dist/server.js &
server_pid=$!

attempt=0
until wget -q -O /dev/null http://127.0.0.1:3000/healthz; do
    if ! kill -0 "$server_pid" 2>/dev/null; then
        wait "$server_pid"
        server_status=$?
        echo "ERROR: The Starbase application server exited during startup."
        if [ "$server_status" -eq 0 ]; then server_status=1; fi
        exit "$server_status"
    fi
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 60 ]; then
        echo "ERROR: The Starbase application server did not become ready within 60 seconds."
        stop_services
        exit 1
    fi
    sleep 1
done

echo "Starting nginx..."
"$@" &
nginx_pid=$!

wait -n "$nginx_pid" "$server_pid"
service_status=$?
echo "A Starbase service exited unexpectedly."
stop_services
if [ "$service_status" -eq 0 ]; then service_status=1; fi
exit "$service_status"