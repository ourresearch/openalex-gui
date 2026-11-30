<template>
  <v-menu
    max-width="800"
    class="rounded-lg"
    location="bottom"
    :close-on-content-click="false"
    v-model="isMenuOpen"
  >
    <template v-slot:activator="{ props }">
      <v-chip
        v-bind="props"
        variant="outlined"
        label
        class="option mr-1 px-3 py-2 mb-1 mt-1 font-weight-regular hover-color-1 text-body-2 light-border"
        @click.stop="handleClick"
      >
        <template v-if="filterDisplayValue">
          <v-icon v-if="entityData?.isCollection" size="small" start>mdi-folder-outline</v-icon>
          {{ filters.truncate(filterDisplayValue) }}
        </template>
        <template v-else>
          loading...
        </template>
      </v-chip>
    </template>

    <v-card :loading="isLoading" v-if="myEntityConfig" class="rounded-sm elevation-2">
      <v-card-title>
        {{ filterDisplayValue }}
      </v-card-title>
      <v-card-subtitle class="mb-0 pb-0">
        {{ filterValue }}
      </v-card-subtitle>

      <v-divider class="my-2" />
      
      <v-card-text class="py-2">
        <div v-if="entityData?.isCollection">
          <div v-if="entityData?.description" class="mb-1 text-body-2">
            {{ entityData.description }}
          </div>
          <div v-if="entityData?.member_count !== undefined">
            <strong>Members:</strong> {{ filters.toPrecision(entityData.member_count) }}
          </div>
        </div>
        <template v-else>
          <div v-if="entityData?.works_count !== undefined" class="mb-1">
            <strong>Works count:</strong> {{ filters.toPrecision(entityData.works_count) }}
          </div>
          <div v-if="entityData?.cited_by_count !== undefined">
            <strong>Citations count:</strong> {{ filters.toPrecision(entityData.cited_by_count) }}
          </div>
        </template>
      </v-card-text>

      <v-divider />

      <v-card-actions class="justify-end">
        <v-btn
          v-if="!entityData?.isCollection"
          variant="plain"
          class="text-black"
          :to="filters.entityZoomLink(filterValue)"
        >
          Profile
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          @click="handleRemove"
        >
          Remove
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-menu>
</template>


<script setup>
import { ref, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import axios from 'axios';

import { api } from '@/api';
import filters from '@/filters';
import * as openalexId from '@/openalexId';
import { isCollectionId } from '@/openalexId';
import { getEntityConfig } from '@/entityConfigs';
import { getFacetConfig } from '@/facetConfigUtils';
import { urlBase, axiosConfig } from '@/apiConfig.js';

defineOptions({name: "FilterSelectOption"});

const emit = defineEmits(['delete']);

const props = defineProps({
  disabled: Boolean,
  filterValue: String,
  filterKey: String,
  close: Boolean,
  openMenu: Boolean,
  position: Number
});

// Store
const store = useStore();
const entityType = computed(() => store.getters.entityType);

// State
const isLoading = ref(false);
const isMenuOpen = ref(false);
const entityData = ref(null);
const myEntityConfig = ref(null);

// Configs
const filterConfig = computed(() =>
  getFacetConfig(entityType.value, props.filterKey)
);

const isValueNull = computed(() =>
  props.filterValue.split('/').slice(-1)[0] === 'null'
);

const nullDisplayValue = computed(() =>
  filterConfig.value.displayNullAs ?? 'Unknown'
);

// Display value - use award-specific fallback for awards
const filterDisplayValue = computed(() => {
  if (!entityData.value) return null; // Still loading
  if (entityData.value.display_name) return entityData.value.display_name;
  // For awards, use funder_award_id fallback
  const valueEntityType = openalexId.getEntityType(props.filterValue);
  if (valueEntityType === 'awards') {
    return filters.getAwardDisplayTitle(entityData.value);
  }
  return 'Untitled';
});

function handleClick() {
  if (entityData.value?.hideMenu) {
    isMenuOpen.value = false;
  } else {
    // Let v-model handle toggling
  }
}

function handleRemove() {
  isMenuOpen.value = false;
  emit('delete');
}

// Lifecycle
onMounted(async () => {
  isLoading.value = true;

  if (isValueNull.value) {
    entityData.value = {
      display_name: nullDisplayValue.value,
      hideMenu: true
    };
  } else if (filterConfig.value.isStringOnly) {
    entityData.value = {
      // valueDisplayNames: a closed vocabulary's own labels (oxjob #1709)
      display_name: filterConfig.value.valueDisplayNames?.[props.filterValue.toLowerCase()] ?? props.filterValue,
      hideMenu: true
    };
  } else if (props.filterKey === 'collection' || isCollectionId(props.filterValue)) {
    // Collections live in users-api, not OpenAlex elastic-api. Resolve via
    // /collections/<id> (owner, or anyone when shared by link, oxjob #646) and
    // render with a collection-shaped menu (no "Profile" link). Detect by VALUE
    // (col_ prefix) too, so a collection used as a regular entity-ID field's
    // value (cross-type filter, oxjob #273) also renders as a collection, not
    // as a failed entity lookup.
    try {
      const resp = await axios.get(
        `${urlBase.userApi}/collections/${encodeURIComponent(props.filterValue)}`,
        axiosConfig({ userAuth: true })
      );
      entityData.value = { ...resp.data, isCollection: true };
      myEntityConfig.value = { name: 'collections', icon: 'mdi-folder-outline' };
    } catch (e) {
      entityData.value = {
        display_name: props.filterValue,
        hideMenu: true,
      };
    }
  } else {
    try {
      entityData.value = await api.getEntity(props.filterValue);
      const myEntityType = openalexId.getEntityType(props.filterValue);
      myEntityConfig.value = getEntityConfig(myEntityType);
    } catch (e) {
      entityData.value = {
        display_name: props.filterValue,
        hideMenu: true
      };
    }
  }

  isLoading.value = false;
});
</script>


<style scoped lang="scss">
.option {
  font-weight: bold;
  cursor: pointer;
}
.light-border {
  border-color: #ddd !important;
}
.text-black {
  color: #000 !important;
  opacity: 1 !important;
}
</style>