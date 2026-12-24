/**
 * Scene recipes optimized for short social clips.
 * Each recipe is deterministic so repeated runs produce similar footage.
 */

import { msg, t } from '../i18n/index.js';

const PUBLIC_SCENE_RECIPES = [
  {
    id: 'flights-radar',
    title: msg('Global Flights Radar'),
    durationSec: 30,
    style: 'retro',
    ui: { hidePanels: true, hudMode: 'minimal', safeFrame: '16:9' },
    layers: { flights: true },
    post: {
      bloom: 62,
      sharpen: true,
      detectionMode: 'OFF',
    },
    cameraPath: [
      {
        lat: 20.0,
        lon: -30.0,
        alt: 19000000,
        heading: 25,
        pitch: -65,
        roll: 0,
        duration: 6,
        hold: 1,
      },
      {
        lat: 46.0,
        lon: 2.0,
        alt: 8000000,
        heading: 40,
        pitch: -52,
        roll: 0,
        duration: 5,
        hold: 1,
      },
      {
        lat: 35.0,
        lon: 139.0,
        alt: 4200000,
        heading: 22,
        pitch: -46,
        roll: 0,
        duration: 5,
        hold: 1,
      },
      {
        lat: 37.6,
        lon: -122.4,
        alt: 1700000,
        heading: 8,
        pitch: -40,
        roll: 0,
        duration: 5,
        hold: 1,
      },
      {
        lat: 0.0,
        lon: -20.0,
        alt: 12000000,
        heading: -10,
        pitch: -70,
        roll: 0,
        duration: 4,
        hold: 0,
      },
    ],
  },
];

/** Build the recipe list without mutating stored user-authored projects. */
function createSceneRecipes({ localDemoRecipes = [] } = {}) {
  return [...localDemoRecipes, ...PUBLIC_SCENE_RECIPES];
}

export const SCENE_RECIPES = createSceneRecipes();

/** Append recipes (shot packs added to an existing scene). None are built in. */
export const SCENE_APPEND_RECIPES = [];

function getSceneRecipeById(id) {
  return SCENE_RECIPES.find((recipe) => recipe.id === id) || null;
}

export function getSceneAppendRecipeById(id) {
  return SCENE_APPEND_RECIPES.find((recipe) => recipe.id === id) || null;
}

// Built-in shot titles stay English in recipes and saved projects (upgrades
// and bindings match them verbatim). These are their display names; a title
// the user typed shows as typed. Place names inside them stay Latin.
const BUILTIN_SHOT_TITLES = new Set([]);

/**
 * Display title for a scene: the localized recipe name while the stored title
 * still matches the built-in verbatim, the stored title otherwise.
 * @param {{id?: string, title?: string}} scene
 * @returns {string}
 */
export function displaySceneTitle(scene) {
  const builtin = SCENE_RECIPES.find((recipe) => recipe.id === scene?.id);
  if (builtin?.title && scene.title === builtin.title) return t(builtin.title);
  const title = scene?.title || '';
  // Only the generated "Scene N" localizes; an operator-typed "Scene 007"
  // keeps its digits, so the number stays a string (no Number() round trip).
  const numbered = /^Scene ([1-9]\d*)$/.exec(title);
  return numbered ? t('Scene {n}', { n: numbered[1] }) : title;
}

/**
 * Display title for a shot: built-in titles and the numbered "Shot N"
 * fallback localize; any other title shows as stored.
 *
 * With `shot`, a built-in title localizes only for a recipe shot
 * (`sourcePackId`), so a typed title that matches a built-in one stays as
 * typed. Without `shot`, the title alone decides.
 * @param {string} title
 * @param {{id?: string, sourcePackId?: string}} [shot]
 * @param {{id?: string, appliedShotPacks?: Array<{id?: string, shotBindings?: Object<string, string>}>}} [scene]
 *   The shot's scene, for projects saved before shots recorded their source
 *   pack.
 * @returns {string}
 */
export function displayShotTitle(title, shot = undefined, scene = undefined) {
  const text = typeof title === 'string' ? title : '';
  const fromRecipe = shot
    ? Boolean(shot.sourcePackId) || recipeDeclaresShotTitle(scene, shot, text)
    : true;
  if (fromRecipe && BUILTIN_SHOT_TITLES.has(text)) return t(text);
  const numbered = /^Shot ([1-9]\d*)$/.exec(text);
  return numbered ? t('Shot {n}', { n: numbered[1] }) : text;
}

/** Whether the built-in recipe behind a scene declares this shot's title. */
function recipeDeclaresShotTitle(scene, shot, title) {
  const recipe = scene?.id ? getSceneRecipeById(scene.id) : null;
  if (!recipe) return false;
  const declares = (path) =>
    Array.isArray(path) && path.some((keyframe) => keyframe?.title === title);
  if (declares(recipe.cameraPath)) return true;
  // A bootstrap recipe seeds legacy "Shot N" keyframes; the upgrade replaces
  // them with the append recipe's bootstrap shots, which carry no source pack.
  // The pack marker binds each of those titles to its shot id, so a shot the
  // operator later gave the same title stays as typed.
  return SCENE_APPEND_RECIPES.some(
    (append) =>
      append.legacySceneBootstrap?.targetSceneTitle === recipe.title &&
      declares(append.legacySceneBootstrap.cameraPath) &&
      Boolean(shot?.id) &&
      (Array.isArray(scene.appliedShotPacks)
        ? scene.appliedShotPacks
        : []
      ).some(
        (marker) =>
          marker?.id === append.id && marker.shotBindings?.[title] === shot.id,
      ),
  );
}
