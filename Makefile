.PHONY: all build dev test test-race test-pi-sdk test-scripts test-browser test-browser-install lint fmt install clean prebuild-assets assets css model-prices

all: build

build: prebuild-assets
	go build -tags=prebuilt_web $(if $(VERSION),-ldflags '-X main.version=$(VERSION)') -o kaban ./cmd/kaban

# Regenerate even after a checkout removes an input. Run the generator on
# the host when GOOS or GOARCH selects another target for the binary.
prebuild-assets:
	GOOS=$$(go env GOHOSTOS) GOARCH=$$(go env GOHOSTARCH) go run -mod=vendor ./cmd/internal/webassets

# Build and run the daemon against a throwaway board in .dev/, with the web UI
# served from this working copy. See hack/dev.sh. KABAN_DEV_PORT overrides 8081.
dev: build
	./hack/dev.sh

# Re-download all vendored web assets and rebuild app.css. Run after bumping a
# version in hack/vendor-assets.sh. Not a build dependency: the outputs are
# committed and embedded, so plain `go build`/`go install` stays offline.
assets:
	./hack/vendor-assets.sh

# Rebuild only internal/web/static/app.css. Run after changing Tailwind classes
# in static/index.html or any module under internal/web/ui/.
css:
	./hack/build-css.sh

test:
	./hack/test-go.sh

test-race:
	./hack/test-go.sh -race

BROWSER_CACHE ?= $(if $(XDG_CACHE_HOME),$(XDG_CACHE_HOME),$(HOME)/.cache)/kaban-playwright
BROWSER_ENGINE ?= chromium|webkit

test-browser-install:
	npm ci --prefix internal/web/testdata --ignore-scripts --no-audit --no-fund
	PLAYWRIGHT_BROWSERS_PATH="$(BROWSER_CACHE)" node internal/web/testdata/node_modules/playwright/cli.js install chromium webkit

test-browser:
	KABAN_TEST_BROWSER=1 PLAYWRIGHT_BROWSERS_PATH="$(BROWSER_CACHE)" go test -count=1 -timeout 62m ./internal/web ./internal/artifact -run '^(TestMobileBrowserJS|TestBBFrameBrowser|TestComponentKitBrowser)$$/^($(BROWSER_ENGINE))$$' -v

test-pi-sdk:
	node --test internal/daemon/testdata/pi_extension.sdk.test.mjs

test-scripts:
	./hack/changelog-for-release.test.sh
	./hack/update-model-prices.test.sh
	./hack/test-go.test.sh

# Refresh the committed catalog explicitly; normal builds and tests only read
# its embedded snapshot and do not contact OpenRouter.
model-prices:
	./hack/update-model-prices.py --output internal/pricing/catalog.json

lint:
	golangci-lint run
	go mod tidy -diff
	go tool govulncheck ./...
	go tool deadcode -test ./...

fmt:
	golangci-lint fmt

install: prebuild-assets
	go install -tags=prebuilt_web ./cmd/kaban

clean:
	rm -f kaban internal/web/assets.bin
	go clean ./...
