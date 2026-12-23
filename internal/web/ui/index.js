// Bundle entry. esbuild compiles this and everything it imports into one IIFE
// served as /app.js.
//
// Each import below is a mixin factory returning part of one flat Alpine
// component, the shape settings.js and stats.js already had. They are merged
// into one object, so `this` inside any of them is the whole component and a
// method may call across module lines freely. No two mixins may define the
// same key; merge() throws if they do.
import { kabanActivity } from './activity.js';
import { kabanActivityMarkup } from './activity_markup.js';
import { kabanAgentPicker } from './agent_picker.js';
import { kabanApp } from './app.js';
import { kabanAutomations } from './automations.js';
import { kabanArchive, archiveDerive } from './archive.js';
import { kabanAssistant, assistantStream } from './assistant.js';
import { kabanAssistantFloating } from './assistant_floating.js';
import { kabanAssistantMarkup } from './assistant_markup.js';
import { kabanBoard } from './board.js';
import { kabanBots } from './bots.js';
import { kabanBoardFilters } from './board_filters.js';
import { kabanBoardQuery } from './board_query.js';
import { kabanTicketFields } from './ticket_fields.js';
import { kabanCreate } from './create.js';
import { kabanCreateComposer } from './create_composer.js';
import { kabanCompanion } from './companion.js';
import { kabanArtifacts } from './artifacts.js';
import { kabanDetail } from './detail.js';
import { kabanDetailView } from './detail_view.js';
import { kabanDialogs } from './dialogs.js';
import { kabanDetailMarkup } from './detail_markup.js';
import { kabanLifecycle } from './lifecycle.js';
import { kabanEpics } from './epics.js';
import { kabanFilter } from './filter.js';
import { kabanIntention } from './intention.js';
import { kabanFollowUp } from './follow_up.js';
import { kabanMarkdown } from './markdown.js';
import { kabanMobile } from './mobile.js';
import { kabanNotes } from './notes.js';
import { kabanNotify } from './notify.js';
import { kabanPalette } from './palette.js';
import { kabanPond } from './pond.js';
import { kabanPaletteFilters } from './palette_filters.js';
import { kabanPluginCommands } from './plugin_commands.js';
import { pluginForms } from './plugin_forms.js';
import { kabanPlugins } from './plugins.js';
import { kabanRelations } from './relations.js';
import { kabanReviewQueue } from './review_queue.js';
import { kabanRunConfirm } from './run_confirm.js';
import { kabanSettings } from './settings.js';
import { kabanSupervisor } from './supervisor.js';
import { statsDerive, kabanStats } from './stats.js';
import { kabanTerminal, termState } from './terminal.js';
import { kabanTickets } from './tickets.js';
import { kabanTicketInputs } from './ticket_inputs.js';
import { kabanTransfers } from './transfers.js';
import { kabanToday } from './today.js';
import { kabanTicketLookup } from './ticket_lookup.js';
import { kabanSources } from './sources.js';
import { kabanWhatsNew } from './whats_new.js';

// Object.assign would read each source's getters as it copied them, and
// `columns` and `createPreviewYaml` would then run against a half-built
// component. Copying descriptors keeps a getter a getter, so it evaluates on
// the merged object the way it did when all of this was one literal.
//
// Throwing on a repeated key is the point of doing this by hand: a silent
// overwrite loses whichever method was defined first, and the symptom is a
// dead button rather than an error. Failing here fails wherever the bundle
// runs, browser included, not only under the node test.
function merge(...mixins) {
  const component = {};
  for (const mixin of mixins) {
    for (const key of Reflect.ownKeys(mixin)) {
      if (Object.hasOwn(component, key)) throw new Error(`kaban(): two mixins define ${String(key)}`);
    }
    Object.defineProperties(component, Object.getOwnPropertyDescriptors(mixin));
  }
  return component;
}

function kaban() {
  return merge(
    kabanApp(),
    kabanAutomations(),
    kabanBots(),
    kabanTickets(),
    kabanTicketLookup(),
    kabanSources(),
    kabanTransfers(),
    kabanTicketFields(),
    kabanCreate(),
    kabanCreateComposer(),
    kabanAgentPicker(),
    kabanArtifacts(),
    kabanDetail(),
    kabanDetailView(),
    kabanDialogs(),
    kabanDetailMarkup(),
    kabanTicketInputs(),
    kabanLifecycle(),
    kabanBoard(),
    kabanBoardFilters(),
    kabanBoardQuery(),
    kabanReviewQueue(),
    kabanFilter(),
    kabanIntention(),
    kabanPond(),
    kabanFollowUp(),
    kabanTerminal(),
    kabanPalette(),
    kabanPaletteFilters(),
    kabanPluginCommands(),
    pluginForms(),
    kabanPlugins(),
    kabanMarkdown(),
    kabanNotes(),
    kabanNotify(),
    kabanRelations(),
    kabanRunConfirm(),
    kabanActivity(),
    kabanActivityMarkup(),
    kabanMobile(),
    kabanSettings(),
    kabanStats(),
    kabanToday(),
    kabanArchive(),
    kabanEpics(),
    kabanSupervisor(),
    kabanAssistant(),
    kabanAssistantFloating(),
    kabanAssistantMarkup(),
    kabanCompanion(),
    kabanWhatsNew(),
  );
}

// An IIFE encapsulates everything, so the values reached from outside it have
// to be assigned explicitly:
//
//   kaban         index.html's x-data="kaban()"
//   termState       the xterm handles, which the node suite drives directly
//   assistantStream the assistant's EventSource handle, driven the same way
//   statsDerive     the stats bucketing, which the node suite drives directly
//   archiveDerive   the archive's filter and sort, driven the same way
//
// theme.js stays separate so it can run before first paint. The bundle calls
// its shared theme helpers as globals.
globalThis.kaban = kaban;
globalThis.termState = termState;
globalThis.assistantStream = assistantStream;
globalThis.statsDerive = statsDerive;
globalThis.archiveDerive = archiveDerive;
