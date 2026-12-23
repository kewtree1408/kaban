package cli

import (
	"bytes"
	"flag"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestPluginHelpAndSkills(t *testing.T) {
	var menu, headings bytes.Buffer
	assert.True(t, WriteCommandHelp(&menu, "plugin"))
	assert.NoError(t, Skills(&headings, []string{"list", "cli"}))
	var grouped, registered []string
	for _, group := range pluginHelpGroups {
		grouped = append(grouped, group.commands...)
		assert.Contains(t, menu.String(), group.title+":")
		var guide bytes.Buffer
		assert.NoError(t, Skills(&guide, []string{"show", "plugins", group.guide}))
	}
	plugin, _ := LookupCommand("plugin")
	for _, child := range plugin.Subcommands {
		registered = append(registered, child.Name)
		name := "kaban plugin " + child.Name
		assert.Contains(t, headings.String(), "\n"+name+"\n")
		var section bytes.Buffer
		assert.NoError(t, Skills(&section, []string{"show", "cli", name}))
		assert.Contains(t, section.String(), "Usage: "+name)
		assert.Contains(t, section.String(), child.Desc)
		for _, f := range child.AllFlags() {
			assert.Contains(t, section.String(), "\n  -"+f.Name)
		}
	}
	assert.ElementsMatch(t, registered, grouped)
	for name, want := range map[string]string{
		"plugin state inspect": "inspect DIR",
		"plugin state migrate": "migrate DIR",
		"plugin new":           strings.Join(PluginTemplates, ", "),
		"plugin install":       "not available to stage agents",
	} {
		var out bytes.Buffer
		assert.True(t, WriteCommandHelp(&out, name))
		assert.Contains(t, out.String(), want)
	}
}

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
			want: []string{"Usage: kaban new [flags] TITLE\n", "--status open", "default to todo", "omit TITLE", "\nDocs: https://kewtree1408.github.io/kaban/tickets/\n"},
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
			name: "init",
			want: []string{"Remote init defaults to todo", "--status open"},
		},
		{
			name: "plugin test",
			want: []string{"version 2 JSON fixture", "kaban skills show plugins 'Test a workflow action'"},
		},
		{
			name: "plugin call",
			want: []string{"package:PATH", "kaban skills show plugins 'Test a callback offline'"},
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
