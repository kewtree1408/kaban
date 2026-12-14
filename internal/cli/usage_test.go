package cli

import (
	"bytes"
	"flag"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestWriteUsage(t *testing.T) {
	cases := []struct {
		name    string
		noFlags bool
		want    []string
		notWant []string
	}{
		{
			name:    "fmt",
			noFlags: true,
			want: []string{
				"Usage: kaban fmt\n\nFormat stream-json from stdin\n",
				"\nReference: kaban skills show cli \"kaban fmt\"\nDocs: https://kewtree1408.github.io/kaban/cli/\n",
			},
			notWant: []string{"[flags]", "Flags:"},
		},
		{
			name: "dep",
			want: []string{
				"Usage: kaban dep [flags] TICKET_ID DEPENDENCY_ID\n\nMake a ticket wait on another one\n",
				"\nFlags:\n  -config string\n",
				"\nReference: kaban skills show cli \"kaban dep\"\n",
			},
			notWant: []string{"Commands:"},
		},
		{
			name: "new",
			want: []string{"Usage: kaban new [flags] TITLE\n", "\nDocs: https://kewtree1408.github.io/kaban/tickets/\n"},
		},
		{
			name: "release",
			want: []string{"Usage: kaban release [flags] [TICKET_ID]\n"},
		},
		{
			name: "config",
			want: []string{"Usage: kaban config [flags]\n", "\nCommands:\n  edit       Edit configuration\n  get        Read one running setting\n"},
		},
		{
			name: "config edit",
			want: []string{"Usage: kaban config edit [flags]\n\nEdit configuration\n", "Reference: kaban skills show cli \"kaban config\"\n"},
		},
		{
			name: "config get",
			want: []string{
				"Usage: kaban config get [flags] KEY\n\nRead one running setting\n",
				"\nReference: kaban skills show cli \"kaban config\"\nDocs: https://kewtree1408.github.io/kaban/configuration/\n",
			},
		},
		{
			name:    "not-a-verb",
			want:    []string{"Usage of not-a-verb:\n  -config string\n"},
			notWant: []string{"Reference:", "Docs:"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var out bytes.Buffer
			fs := flag.NewFlagSet(tc.name, flag.ContinueOnError)
			fs.SetOutput(&out)
			if !tc.noFlags {
				fs.String("config", "", "path to config file")
			}
			WriteUsage(fs)
			for _, want := range tc.want {
				assert.Contains(t, out.String(), want)
			}
			for _, notWant := range tc.notWant {
				assert.NotContains(t, out.String(), notWant)
			}
		})
	}
}
