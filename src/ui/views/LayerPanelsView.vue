<script setup>
import { t } from '../../i18n/index.js';
import RailPanel from '../rail/RailPanel.vue';
import DrawControls from './panels/DrawControls.vue';
import GeoImport from './panels/GeoImport.vue';
import LayerSectionIndex from './panels/LayerSectionIndex.vue';
import LayerFinder from './panels/LayerFinder.vue';
import DataLibraryBrowse from './panels/DataLibraryBrowse.vue';
</script>

<template>
  <div id="left-panel-stack" class="ui-scroll">
  <!-- Data Layer Toggle Panel -->
  <RailPanel id="data-panel" start-collapsed class="active" :title="t('DATA LAYERS')">
    <template #actions><LayerFinder part="buttons" /></template>
    <LayerFinder part="bar" />
    <div id="data-toggles" class="data-toggle-list ui-scroll"></div>
    <LayerSectionIndex />
    <!-- Data Library: Browse and its dialog (src/ui/libraryBrowser.js). -->
    <DataLibraryBrowse />
  </RailPanel>

  <!-- Utilities: Draw, Import -->
  <RailPanel id="utilities-panel" start-collapsed :title="t('UTILITIES')" :hint="t('Drawing and your own files')" scroll>
    <div class="utilities-tools"><DrawControls /><GeoImport /></div>
  </RailPanel>

  </div>
</template>
