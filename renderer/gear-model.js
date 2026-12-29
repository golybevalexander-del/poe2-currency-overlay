'use strict';
(function (root) {
  const RESISTS = ['fire', 'cold', 'lightning', 'chaos'];
  const SKILL_LEVELS = {
    skillAll: 'all Skills', skillAttack: 'all Attack Skills', skillSpell: 'all Spell Skills',
    skillMelee: 'all Melee Skills', skillProjectile: 'all Projectile Skills', skillMinion: 'all Minion Skills',
    skillFire: 'all Fire Skills', skillCold: 'all Cold Skills', skillLightning: 'all Lightning Skills',
    skillChaos: 'all Chaos Skills', skillElemental: 'all Elemental Skills',
    skillFireSpell: 'all Fire Spell Skills', skillColdSpell: 'all Cold Spell Skills',
    skillLightningSpell: 'all Lightning Spell Skills', skillChaosSpell: 'all Chaos Spell Skills',
    skillPhysicalSpell: 'all Physical Spell Skills', skillCurse: 'all Curse Skills',
    skillTrap: 'all Trap Skills', skillMark: 'all Mark Skills',
    skillStrength: 'all Skills with a Strength requirement', skillDexterity: 'all Skills with a Dexterity requirement',
    skillIntelligence: 'all Skills with an Intelligence requirement',
    skillCorrupted: 'all Corrupted Skill Gems', skillCorruptedSpell: 'all Corrupted Spell Skill Gems',
    skillGrenade: 'all Grenade Skill Gems', skillHazard: 'all Hazard Skill Gems', skillHerald: 'all Herald Skill Gems',
    skillNova: 'all Nova Skill Gems', skillPlant: 'all Plant Skill Gems', skillSlam: 'all Slam Skill Gems',
    skillStorm: 'all Storm Skill Gems', skillStrike: 'all Strike Skill Gems', skillTotem: 'all Totem Skill Gems',
    skillWarcry: 'all Warcry Skill Gems', skillWind: 'all Wind Skill Gems',
    skillDespair: 'Despair Skills', skillEnfeeble: 'Enfeeble Skills', skillTemporalChains: 'Temporal Chains Skills',
    skillVulnerability: 'Vulnerability Skills', skillElementalWeakness: 'Elemental Weakness Skills',
  };
  const SKILL_REFS = Object.fromEntries(Object.entries(SKILL_LEVELS).map(([metric, scope]) => [`# to level of ${scope.toLowerCase()}`, metric]));
  const CATEGORIES = {
    resistances: RESISTS,
    attributes: ['strength', 'dexterity', 'intelligence', 'strengthIncrease', 'dexterityIncrease', 'intelligenceIncrease'],
    resources: ['life', 'lifeIncrease', 'mana', 'manaIncrease', 'lifeRegen', 'manaRegen',
      'lifeRegenPercent', 'manaRegenPercent', 'lifeRegenRate', 'manaRegenRate',
      'lifeOnKill', 'manaOnKill', 'lifeOnKillPercent', 'manaOnKillPercent'],
    defences: ['armour', 'evasion', 'energyShield', 'runicWard', 'block',
      'armourFlat', 'evasionFlat', 'energyShieldFlat', 'runicWardFlat',
      'armourIncrease', 'evasionIncrease', 'energyShieldIncrease', 'runicWardIncrease', 'blockIncrease'],
    utility: ['rarity', 'movementSpeed', 'spirit', 'spiritIncrease', ...Object.keys(SKILL_LEVELS), 'skillOther'],
  };
  const METRICS = Object.values(CATEGORIES).flat();
  const FLAT = new Set(['strength', 'dexterity', 'intelligence', 'life', 'mana', 'armour', 'evasion', 'energyShield', 'runicWard', 'spirit',
    'armourFlat', 'evasionFlat', 'energyShieldFlat', 'runicWardFlat']);
  const UNIT = Object.fromEntries(METRICS.map((metric) => [metric,
    SKILL_LEVELS[metric] || metric === 'skillOther' ? 'levels' : ['lifeOnKill', 'manaOnKill'].includes(metric) ? 'perKill'
      : ['lifeOnKillPercent', 'manaOnKillPercent'].includes(metric) ? 'percentPerKill'
      : FLAT.has(metric) ? 'flat' : ['lifeRegen', 'manaRegen'].includes(metric) ? 'perSecond'
      : ['lifeRegenPercent', 'manaRegenPercent'].includes(metric) ? 'percentPerSecond' : 'percent']));
  const CHARMS = ['charm1', 'charm2', 'charm3', 'charm4', 'charm5', 'charm6'];
  const SLOTS = ['helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ringLeft', 'ringRight',
    'weaponI', 'offhandI', 'weaponII', 'offhandII', 'lifeFlask', 'manaFlask', ...CHARMS];
  const FIXED = { Helmet: ['helmet'], 'Body Armour': ['body'], Gloves: ['gloves'], Boots: ['boots'],
    Belt: ['belt'], Amulet: ['amulet'], Ring: ['ringLeft', 'ringRight'], Charm: CHARMS };
  const TWO_HAND = new Set(['Two Hand Mace', 'Two Hand Axe', 'Two Hand Sword', 'Warstaff', 'Staff', 'Bow', 'Crossbow', 'Talisman', 'TrapTool']);
  const DUAL = new Set(['One Hand Mace', 'One Hand Axe', 'One Hand Sword', 'Claw', 'Dagger', 'Flail', 'Spear']);
  const MAIN = new Set([...TWO_HAND, ...DUAL, 'Wand', 'Sceptre', 'Rune Dagger']);
  const OFFHAND = new Set([...DUAL, 'Shield', 'Buckler', 'Targe', 'CrestShield', 'Focus', 'Quiver']);
  const zero = () => Object.fromEntries(METRICS.map((key) => [key, 0]));
  const relevant = (text) => /resistan|rarity|bonuses gained from|attributes?|strength|dexterity|intelligence|maximum (?:life|mana)|regenerat|(?:life|mana).*(?:kill|recover)|(?:gain|recover).*(?:life|mana)|to level of|armour|evasion|energy shield|runic ward|block chance|movement speed|spirit|(?:rune|soul core).*(?:effect|double)|(?:effect|double).*(?:rune|soul core)/i.test(text);
  const otherPrincipal = (text) => /^(?:Minions|Allies|Companions|Enemies|Enemy|Notable Passive Skills|Small Passive Skills|Ice Crystals)\b/i.test(text)
    || /\b(?:Penetrates?|Ignore(?:s)? Enemy|ignore non-negative Enemy)\b/i.test(text);
  const normalizedLine = (text) => text.replace(/ \((?:rune|implicit|crafted|fractured|desecrated|enchant)\)$/i, '')
    .replace(/[+-]?\d+(?:\.\d+)?(?:\([^)]*\))?/g, '#').replace(/\+#/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
  const effectTargets = {
    '#% increased bonuses gained from Equipped Rings': ['ringLeft', 'ringRight'],
    '#% increased bonuses gained from left Equipped Ring': ['ringLeft'],
    '#% increased bonuses gained from right Equipped Ring': ['ringRight'],
    '#% increased bonuses gained from Equipped Rings and Amulets': ['ringLeft', 'ringRight', 'amulet'],
    '#% increased bonuses gained from Equipped Quiver': ['offhandI', 'offhandII'],
  };

  function empty() {
    return { schemaVersion: 1, activeSet: 'I', slots: Object.fromEntries(SLOTS.map((key) => [key, { state: 'missing' }])) };
  }
  function validate(value) {
    if (!value || value.schemaVersion !== 1 || !['I', 'II'].includes(value.activeSet)
      || !value.slots || typeof value.slots !== 'object'
      || Object.keys(value.slots).some((key) => !SLOTS.includes(key))) throw new Error('gear.error.invalid_loadout');
    const result = empty();
    result.activeSet = value.activeSet;
    for (const key of SLOTS) {
      const row = value.slots[key];
      // Older schema-1 snapshots predate the additional three charm slots.
      if (row === undefined && ['charm4', 'charm5', 'charm6'].includes(key)) continue;
      if (!row || !['missing', 'empty', 'saved'].includes(row.state)) throw new Error('gear.error.invalid_loadout');
      if (row.state === 'saved') {
        if (typeof row.rawText !== 'string' || !row.rawText.trim() || row.rawText.length > 50000
          || !Number.isSafeInteger(row.savedAt) || row.savedAt < 0) throw new Error('gear.error.invalid_loadout');
        result.slots[key] = { state: 'saved', rawText: row.rawText, savedAt: row.savedAt };
      } else result.slots[key] = { state: row.state };
    }
    return result;
  }
  function splitBlocks(text) {
    if (typeof text !== 'string' || text.length > 300000 || !text.trim()) throw new Error('gear.error.item_text');
    const blocks = text.replace(/^\uFEFF/, '').trim().split(/(?=^(?:Item Class: |Gegenstandsklasse: |Класс предмета: |Classe d'objet: |Clase de objeto: |Classe do Item: ))/m).filter((s) => s.trim());
    if (blocks.length > SLOTS.length || blocks.some((s) => s.length > 50000 || !/^(?:Item Class: |Gegenstandsklasse: |Класс предмета: |Classe d'objet: |Clase de objeto: |Classe do Item: )/.test(s))) {
      throw new Error('gear.error.item_text');
    }
    return blocks.map((s) => s.trim());
  }
  function destinations(item) {
    if (FIXED[item.category]) return FIXED[item.category];
    if (item.category === 'Flask') {
      if (item.tags.includes('life_flask') || /Life Flask$/.test(item.base)) return ['lifeFlask'];
      if (item.tags.includes('mana_flask') || /Mana Flask$/.test(item.base)) return ['manaFlask'];
      return ['lifeFlask', 'manaFlask'];
    }
    return [...(MAIN.has(item.category) ? ['weaponI', 'weaponII'] : []),
      ...(OFFHAND.has(item.category) ? ['offhandI', 'offhandII'] : [])];
  }
  function valuesFor(ref) {
    const text = ref.toLowerCase();
    if (SKILL_REFS[text]) return { metrics: [SKILL_REFS[text]], maximum: false };
    const exact = {
      '# to strength': ['strength'], '# to dexterity': ['dexterity'], '# to intelligence': ['intelligence'],
      '# to all attributes': ['strength', 'dexterity', 'intelligence'],
      '# to strength and dexterity': ['strength', 'dexterity'],
      '# to strength and intelligence': ['strength', 'intelligence'],
      '# to dexterity and intelligence': ['dexterity', 'intelligence'],
      '#% increased attributes': ['strengthIncrease', 'dexterityIncrease', 'intelligenceIncrease'],
      '#% increased strength': ['strengthIncrease'], '#% increased dexterity': ['dexterityIncrease'],
      '#% increased intelligence': ['intelligenceIncrease'],
      '# to maximum life': ['life'], '#% increased maximum life': ['lifeIncrease'],
      '# to maximum mana': ['mana'], '#% increased maximum mana': ['manaIncrease'],
      '# life regeneration per second': ['lifeRegen'], '# mana regeneration per second': ['manaRegen'],
      'regenerate #% of life per second': ['lifeRegenPercent'], 'regenerate #% of mana per second': ['manaRegenPercent'],
      'regenerate #% of maximum life per second': ['lifeRegenPercent'], 'regenerate #% of maximum mana per second': ['manaRegenPercent'],
      '#% increased life regeneration rate': ['lifeRegenRate'], '#% increased mana regeneration rate': ['manaRegenRate'],
      '#% increased life and mana regeneration rate': ['lifeRegenRate', 'manaRegenRate'],
      'gain # life per enemy killed': ['lifeOnKill'], 'gain # mana per enemy killed': ['manaOnKill'],
      'recover #% of maximum life on kill': ['lifeOnKillPercent'],
      'recover #% of maximum mana on kill': ['manaOnKillPercent'],
      '#% increased armour': ['armourIncrease'], '#% increased evasion rating': ['evasionIncrease'],
      '#% increased energy shield': ['energyShieldIncrease'], '#% increased runic ward': ['runicWardIncrease'],
      '#% increased maximum runic ward': ['runicWardIncrease'], '#% increased block chance': ['blockIncrease'],
      '# to armour': ['armourFlat'], '# to evasion rating': ['evasionFlat'],
      '# to maximum energy shield': ['energyShieldFlat'], '# to maximum runic ward': ['runicWardFlat'],
      '# to armour and evasion rating': ['armourFlat', 'evasionFlat'],
      '#% increased global armour, evasion and energy shield': ['armourIncrease', 'evasionIncrease', 'energyShieldIncrease'],
      '#% increased armour and evasion': ['armourIncrease', 'evasionIncrease'],
      '#% increased armour and energy shield': ['armourIncrease', 'energyShieldIncrease'],
      '#% increased evasion and energy shield': ['evasionIncrease', 'energyShieldIncrease'],
      '#% increased armour, evasion and energy shield': ['armourIncrease', 'evasionIncrease', 'energyShieldIncrease'],
      '#% increased movement speed': ['movementSpeed'], '# to spirit': ['spirit'], '#% increased spirit': ['spiritIncrease'],
    };
    if (exact[text]) return { metrics: exact[text], maximum: false };
    if (ref === '#% increased Rarity of Items found'
      || ref === '#% increased Rarity of Items found\nYour other Modifiers to Rarity of Items found do not apply') return { metrics: ['rarity'], maximum: false };
    const match = /^#% to (.+) Resistance[s]?$/i.exec(ref);
    if (!match) return null;
    let subject = match[1].toLowerCase();
    const maximum = subject.includes('maximum');
    subject = subject.replace(/\bmaximum\b/g, '').replace(/\s+/g, ' ').trim();
    if (subject === 'all elemental') return { metrics: RESISTS.slice(0, 3), maximum };
    if (subject === 'all') return { metrics: RESISTS, maximum };
    const names = subject.split(' and ');
    if (!names.every((name) => RESISTS.includes(name))) return null;
    return { metrics: names, maximum };
  }
  function affected(ref) {
    const plain = ref.replace(/^Bonded:\s*/i, '');
    const direct = valuesFor(plain);
    if (direct) return direct.metrics;
    if (/^Recover # Mana when you Kill/i.test(plain)) return ['manaOnKill'];
    if (/^Recover #% of maximum Life on Killing/i.test(plain)) return ['lifeOnKillPercent'];
    const conditionless = valuesFor(plain.split(/\b(?:while|when|if|during|recently|on Full|on Low)\b/i)[0].trim());
    if (conditionless) return conditionless.metrics;
    const text = plain.split(/\b(?:while|when|if|during|per|for each|on Full|on Low)\b/i)[0].trim();
    const exact = valuesFor(text);
    if (exact) return exact.metrics;
    if (/to level of/i.test(ref)) return ['skillOther'];
    if (/bonuses gained from/i.test(ref)) return METRICS;
    const result = METRICS.filter((metric) => {
      if (RESISTS.includes(metric)) return /resistan/i.test(ref) && (new RegExp(metric, 'i').test(ref) || /\ball\b/i.test(ref));
      if (metric === 'rarity') return /rarity/i.test(ref);
      if (metric.endsWith('Increase')) return false;
      return new RegExp(metric.replace(/([A-Z])/g, ' $1'), 'i').test(ref);
    });
    return result.length ? result : METRICS;
  }
  function fromParsed(parsed) {
    if (!parsed || !parsed.info || !parsed.rawText) throw new Error('gear.error.item_text');
    const item = {
      name: parsed.originalName || parsed.name || parsed.info.name, base: parsed.info.unique?.base || parsed.info.refName || parsed.info.name,
      category: parsed.category || parsed.info.craftable?.category,
      rarity: parsed.rarity || 'Normal', tags: parsed.info.tags || [],
      icon: /^(?:https:\/\/web\.poecdn\.com\/|ee2:\/\/root\/data\/artwork\/)/.test(parsed.info.icon || '') ? parsed.info.icon : '',
      iconFallback: !!parsed.info.iconFallback,
      rawText: parsed.rawText, contributions: [], interactions: [], conditions: [], warnings: [], otherModifiers: [],
    };
    if (!destinations(item).length) throw new Error('gear.error.not_equipment');
    const triggered = ['Flask', 'Charm'].includes(item.category);
    const warn = (code, ref, metrics = affected(ref)) => item.warnings.push({ code, ref, metrics });
    const accounted = new Set();
    const remember = (text) => String(text || '').split('\n').forEach((line) => accounted.add(normalizedLine(line)));
    const propertyMetrics = { armourAR: 'armour', armourEV: 'evasion', armourES: 'energyShield', armourRW: 'runicWard', armourBLOCK: 'block', weaponSPIRIT: 'spirit' };
    for (const [property, metric] of Object.entries(propertyMetrics)) {
      const value = parsed.equipmentProperties?.[metric] ?? parsed[property];
      if (Number.isFinite(value)) item.contributions.push({ ref: `gear.property.${metric}`, kind: 'property',
        value, metrics: [metric], maximum: false, property: true });
    }
    for (const group of parsed.statsByType || []) {
      if (['pseudo', 'skill'].includes(group.type)) continue;
      const ref = group.stat.ref;
      remember(ref);
      for (const matcher of group.stat.matchers || []) remember(matcher.string);
      for (const source of group.sources || []) remember(source.stat?.translation?.string);
      if (!relevant(ref) || otherPrincipal(ref)) {
        for (const source of group.sources || []) item.otherModifiers.push({
          text: source.stat?.text || ref,
          kind: source.modifier?.info?.type || group.type,
        });
        continue;
      }
      if (!group.sources?.length) warn('gear.warning.value', ref);
      for (const source of group.sources || []) {
        const value = source.contributes?.value;
        const kind = source.modifier?.info?.type || group.type;
        const conditionMapping = valuesFor(ref.replace(/^Bonded:\s*/i, '').split(/\b(?:while|when|if|during|recently)\b/i)[0].trim());
        const contribution = { ref, kind, value, text: source.stat?.text, metrics: affected(ref), maximum: !!conditionMapping?.maximum };
        if (item.category === 'Sceptre' && ['# to Spirit', '#% increased Spirit'].includes(ref)
          && item.contributions.some((line) => line.property && line.metrics.includes('spirit'))) {
          item.otherModifiers.push({ text: source.stat?.text || ref, kind, includedInProperties: true });
          continue;
        }
        const localDefence = /^(?:# to (?:Armour|Evasion Rating|maximum Energy Shield|maximum Runic Ward)|#% increased (?:Armour|Evasion|Energy Shield|Runic Ward|Block chance))/i.test(ref)
          && valuesFor(ref)?.metrics.every((metric) => CATEGORIES.defences.includes(metric))
          && (!group.stat.id || group.stat.id.startsWith('local_'))
          && !/\bGlobal\b/i.test(ref) && !/\b(?:while|when|if|per|during|from)\b/i.test(ref)
          && (['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Shield', 'Buckler', 'Targe', 'CrestShield', 'Focus'].includes(item.category));
        if (localDefence) {
          // Displayed defence properties already include their local flat/increased mods.
          const properties = Object.values(propertyMetrics).filter((metric) =>
            new RegExp(metric.replace(/([A-Z])/g, ' $1').replace('evasion', 'evasion(?: rating)?'), 'i').test(ref));
          if (properties.length && properties.every((metric) => item.contributions.some((line) => line.property && line.metrics.includes(metric)))) {
            item.otherModifiers.push({ text: source.stat?.text || ref, kind, includedInProperties: true });
            continue;
          }
          warn('gear.warning.property_missing', ref, properties.length ? properties : CATEGORIES.defences);
          continue;
        }
        const condition = triggered ? 'gear.condition.effect' : /^Bonded:/.test(ref) ? 'gear.condition.bonded'
          : /\b(?:while|when|if|during|recently|on Full|on Low|on Killing a)\b/i.test(ref) ? 'gear.condition.printed' : null;
        if (condition) {
          item.conditions.push({ ...contribution, condition });
          continue;
        }
        if (effectTargets[ref] && Number.isFinite(value)) {
          item.interactions.push({ ...contribution, type: 'bonus', targets: effectTargets[ref] });
          continue;
        }
        if (ref === 'You cannot increase the Rarity of Items found') {
          warn('gear.warning.rarity_rule', ref, ['rarity']);
          item.interactions.push({ ...contribution, type: 'noPositiveRarity' });
          continue;
        }
        let canonical = ref;
        if (/ per Socket filled$/.test(ref)) {
          canonical = ref.replace(/ per Socket filled$/, '');
          // The parser exposes sockets, not a reliable count of filled sockets.
          warn('gear.warning.socket_count', ref, valuesFor(canonical)?.metrics);
          continue;
        }
        const mapping = valuesFor(canonical);
        if (!mapping) {
          if (/Strength Requirement|Dexterity Requirement|Intelligence Requirement|Attribute Requirements|Armour Break|Stun|Damage|Leech/i.test(ref)) {
            item.otherModifiers.push({ text: source.stat?.text || ref, kind });
          } else warn('gear.warning.unsupported', ref);
          continue;
        }
        if (!Number.isFinite(value)) { warn('gear.warning.value', ref, mapping.metrics); continue; }
        item.contributions.push({ ...contribution, ...mapping, value,
          exclusiveRarity: ref.includes('Your other Modifiers') });
      }
    }
    for (const unknown of parsed.unknownModifiers || []) {
      // Localized unknown text cannot safely be classified by English keywords.
      warn('gear.warning.unknown', unknown.text);
      remember(unknown.text);
    }
    // Some tooltip sections are consumed as properties by the shared parser.
    // Never let an unaccounted English resistance/rarity line disappear.
    const body = parsed.rawText.split(/\r?\n--------\r?\n/).slice(1).join('\n');
    for (const line of body.split(/\r?\n/).map((text) => text.trim())) {
      if (line && !/^[({]/.test(line) && !/^(?:Requires:|Requirements:|Armour:|Evasion Rating:|Energy Shield:|Runic Ward:|Block chance:)/i.test(line)
        && relevant(line) && !otherPrincipal(line) && !accounted.has(normalizedLine(line))) {
        warn('gear.warning.unknown', line);
      }
    }
    if (parsed.isUnidentified) warn('gear.warning.unidentified', item.base, METRICS);
    if (parsed.isVeiled) warn('gear.warning.unrevealed', item.base, METRICS);
    return item;
  }
  function activeSlots(set) {
    return SLOTS.filter((key) => !/^(?:weapon|offhand)(?:I|II)$/.test(key) || key === `weapon${set}` || key === `offhand${set}`);
  }
  function conflicts(loadout, items) {
    const problems = [];
    for (const set of ['I', 'II']) {
      const main = items[`weapon${set}`], off = items[`offhand${set}`];
      if (off?.category === 'Quiver' && loadout.slots[`weapon${set}`].state === 'empty') {
        problems.push({ code: 'gear.error.weapon_conflict', slots: [`weapon${set}`, `offhand${set}`] });
      }
      if (!main || !off) continue;
      if ((TWO_HAND.has(main.category) && !(main.category === 'Bow' && off.category === 'Quiver'))
        || (off.category === 'Quiver' && main.category !== 'Bow')) {
        problems.push({ code: 'gear.error.weapon_conflict', slots: [`weapon${set}`, `offhand${set}`] });
      }
    }
    for (const key of SLOTS) {
      if (items[key] && !destinations(items[key]).includes(key)) problems.push({ code: 'gear.error.slot', slots: [key] });
    }
    return problems;
  }
  function calculate(loadout, items) {
    const keys = activeSlots(loadout.activeSet);
    const result = { totals: zero(), maximum: zero(), slots: {}, warnings: [], conditions: [], missing: [],
      incomplete: [], partial: false, conflicts: conflicts(loadout, items) };
    const incomplete = new Set();
    const activeConflicts = result.conflicts.filter((c) => c.slots.some((key) => keys.includes(key)));
    const invalid = new Set(activeConflicts.flatMap((c) => c.slots));
    const rows = [];
    for (const key of keys) {
      const record = loadout.slots[key], item = items[key];
      result.slots[key] = { totals: zero(), maximum: zero(), lines: [], adjustments: [] };
      if (record.state === 'missing') result.missing.push(key);
      if (record.state !== 'saved') continue;
      if (!item || invalid.has(key)) {
        result.warnings.push({ slot: key, code: 'gear.warning.unread', metrics: METRICS });
        METRICS.forEach((metric) => incomplete.add(metric));
        continue;
      }
      result.conditions.push(...item.conditions.map((c) => ({ ...c, slot: key })));
      for (const warning of item.warnings) {
        result.warnings.push({ ...warning, slot: key });
        warning.metrics.forEach((metric) => incomplete.add(metric));
      }
      for (const line of item.contributions) rows.push({ ...line, slot: key, original: line.value, adjustment: [] });
    }
    for (const key of keys) {
      if (loadout.slots[key].state !== 'saved' || invalid.has(key)) continue;
      for (const effect of items[key]?.interactions || []) {
        if (effect.type !== 'bonus') continue;
        // Jewellery granting its own effect creates a feedback dependency.
        const dependsOnBonus = keys.some((source) => items[source]?.interactions.some((bonus) => bonus.type === 'bonus' && bonus.targets.includes(key)));
        if (effect.targets.includes(key) || dependsOnBonus) {
          result.warnings.push({ slot: key, code: 'gear.warning.interaction', ref: effect.ref, metrics: METRICS });
          METRICS.forEach((metric) => incomplete.add(metric));
          continue;
        }
        for (const row of rows) if (!row.property && effect.targets.includes(row.slot)) row.adjustment.push({ slot: key, value: effect.value });
      }
    }
    const exclusive = rows.filter((row) => row.exclusiveRarity);
    const blockPositive = keys.some((key) => loadout.slots[key].state === 'saved' && !invalid.has(key)
      && items[key]?.interactions.some((i) => i.type === 'noPositiveRarity'));
    if (exclusive.length > 1) {
      result.warnings.push({ code: 'gear.warning.exclusive', metrics: ['rarity'] });
      incomplete.add('rarity');
    }
    for (const row of rows) {
      const effect = row.adjustment.reduce((sum, e) => sum + e.value, 0);
      row.value *= 1 + effect / 100;
      if (!Number.isFinite(row.value) || effect < -100) {
        result.warnings.push({ slot: row.slot, code: 'gear.warning.value', ref: row.ref, metrics: row.metrics });
        row.metrics.forEach((metric) => incomplete.add(metric));
        continue;
      }
      if (effect) {
        result.slots[row.slot].adjustments.push({ code: 'gear.adjust.bonus', ref: row.ref, metrics: row.metrics,
          from: row.original, to: row.value, sources: row.adjustment });
        if (!Number.isInteger(row.value)) {
          result.warnings.push({ slot: row.slot, code: 'gear.warning.rounding', ref: row.ref, metrics: row.metrics });
          row.metrics.forEach((metric) => incomplete.add(metric));
        }
      }
      if (row.metrics.includes('rarity') && ((exclusive.length && !row.exclusiveRarity) || (blockPositive && row.value > 0) || exclusive.length > 1)) {
        result.slots[row.slot].adjustments.push({ code: 'gear.adjust.rarity', ref: row.ref, metrics: row.metrics, from: row.value, to: 0 });
        row.value = 0;
      }
      const field = row.maximum ? 'maximum' : 'totals';
      for (const metric of row.metrics) {
        result[field][metric] += row.value;
        result.slots[row.slot][field][metric] += row.value;
      }
      result.slots[row.slot].lines.push(row);
    }
    result.partial = result.missing.length > 0;
    result.incomplete = [...incomplete];
    return result;
  }
  function proposal(loadout, items, assignments, clearSlots = [], now = Date.now()) {
    const next = validate(loadout), nextItems = { ...items };
    const targets = new Set();
    if (!assignments.length) throw new Error('gear.error.no_items');
    for (const { slot, item } of assignments) {
      if (!slot || !SLOTS.includes(slot) || !item || !destinations(item).includes(slot)) throw new Error('gear.error.slot');
      if (targets.has(slot)) throw new Error('gear.error.duplicate');
      targets.add(slot);
      next.slots[slot] = { state: 'saved', rawText: item.rawText, savedAt: now };
      nextItems[slot] = item;
    }
    for (const key of clearSlots) {
      if (!SLOTS.includes(key) || targets.has(key)) throw new Error('gear.error.slot');
      next.slots[key] = { state: 'empty' };
      delete nextItems[key];
    }
    if (conflicts(next, nextItems).length) throw new Error('gear.error.weapon_conflict');
    return { loadout: validate(next), items: nextItems, before: calculate(loadout, items), after: calculate(next, nextItems) };
  }
  const api = { METRICS, RESISTS, CATEGORIES, UNIT, SKILL_LEVELS, CHARMS, SLOTS, empty, validate, splitBlocks, fromParsed, destinations, activeSlots, conflicts, calculate, proposal };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GearModel = api;
})(typeof window === 'object' ? window : globalThis);
