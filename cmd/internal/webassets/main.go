package main

import (
	"log"
	"os"
	"path/filepath"

	"github.com/kewtree1408/kaban/internal/web"
)

func main() {
	log.SetFlags(0)
	if err := os.Unsetenv("KABAN_WEB_DIR"); err != nil {
		log.Fatal(err)
	}
	if err := generate("internal/web/assets.bin"); err != nil {
		log.Fatal(err)
	}
}

func generate(path string) error {
	// Concurrent builds must never embed a partial file.
	out, err := os.CreateTemp(filepath.Dir(path), "assets.bin-*")
	if err != nil {
		return err
	}
	defer os.Remove(out.Name())
	err = web.WritePrebuiltAssets(out)
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(out.Name(), path)
}
