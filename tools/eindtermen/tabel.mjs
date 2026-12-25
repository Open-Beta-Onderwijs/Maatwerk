// SPDX-License-Identifier: AGPL-3.0-or-later

// The hand-made tables of tools/eindtermen/examenprogramma.mjs: what SLO's dataset does not say.
// The generator stops when a programme of the dataset is in neither PROGRAMMAS nor WEGGELATEN.

const VMBO = ['bb', 'kb', 'gl', 'tl'];
const GLTL = ['gl', 'tl'];

/**
 * Per programme: SLO's prefix (its programme ids change per release), our permanent id, the
 * vakcodes of Bijlage VI (assets/vakcodes/bijlage-vi.json) and the soorten of the law text.
 * The doubtful vakcodes are listed in docs/notes/M5.2-catalogue.md.
 */
export const PROGRAMMAS = [
  // Talen
  ['NE/H', 'nederlands-havo', ['1001'], ['havo']],
  ['NE/vwo', 'nederlands-vwo', ['1001'], ['vwo']],
  ['NE/vmbo', 'nederlands-vmbo', ['0011'], VMBO],
  ['FR/havo', 'fries-havo', ['1017'], ['havo']],
  ['FR/vwo', 'fries-vwo', ['1017'], ['vwo']],
  ['FR/vmbo', 'fries-vmbo', ['1017'], VMBO],
  ['MVT/EN/H', 'engels-havo', ['1002'], ['havo']],
  ['MVT/EN/V', 'engels-vwo', ['1002'], ['vwo']],
  ['EN/vmbo', 'engels-vmbo', ['0071'], VMBO],
  ['MVT/FA/H', 'frans-havo', ['1003'], ['havo']],
  ['MVT/FA/V', 'frans-vwo', ['1003'], ['vwo']],
  ['FA/vmbo', 'frans-vmbo', ['0053'], VMBO],
  ['MVT/DUI/H', 'duits-havo', ['1004'], ['havo']],
  ['MVT/DUI/V', 'duits-vwo', ['1004'], ['vwo']],
  ['DU/vmbo', 'duits-vmbo', ['0063'], VMBO],
  ['MVT/SP/H', 'spaans-havo', ['1005'], ['havo']],
  ['MVT/SP/V', 'spaans-vwo', ['1005'], ['vwo']],
  ['SP/vmbo', 'spaans-vmbo', ['0081'], VMBO],
  ['MVT/IT/H', 'italiaans-havo', ['1006'], ['havo']],
  ['MVT/IT/V', 'italiaans-vwo', ['1006'], ['vwo']],
  ['MVT/RU/H', 'russisch-havo', ['1007'], ['havo']],
  ['MVT/RU/V', 'russisch-vwo', ['1007'], ['vwo']],
  ['MVT/TU/H', 'turks-havo', ['1008'], ['havo']],
  ['MVT/TU/V', 'turks-vwo', ['1008'], ['vwo']],
  ['TU/vmbo', 'turks-vmbo', ['0101'], VMBO],
  ['MVT/AR/H', 'arabisch-havo', ['1009'], ['havo']],
  ['MVT/AR/V', 'arabisch-vwo', ['1009'], ['vwo']],
  ['AR/vmbo', 'arabisch-vmbo', ['0111'], VMBO],
  ['CTC/vwo', 'chinees-vwo', ['1052'], ['vwo']],
  ['LTC/vwo', 'latijn-vwo', ['1110'], ['vwo']],
  ['GTC/vwo', 'grieks-vwo', ['1111'], ['vwo']],
  // Wiskunde and natuurwetenschappen
  ['WI/A/havo', 'wiskunde-a-havo', ['1024'], ['havo']],
  ['WI/A/vwo', 'wiskunde-a-vwo', ['1024'], ['vwo']],
  ['WI/B/havo', 'wiskunde-b-havo', ['1025'], ['havo']],
  ['WI/B/vwo', 'wiskunde-b-vwo', ['1025'], ['vwo']],
  ['WI/C/vwo', 'wiskunde-c-vwo', ['1026'], ['vwo']],
  ['WI/D/havo', 'wiskunde-d-havo', ['1027'], ['havo']],
  ['WI/D/vwo', 'wiskunde-d-vwo', ['1027'], ['vwo']],
  ['WI/vmbo', 'wiskunde-vmbo', ['0153'], VMBO],
  ['NA/havo', 'natuurkunde-havo', ['1023'], ['havo']],
  ['NA/vwo', 'natuurkunde-vwo', ['1023'], ['vwo']],
  ['NASK1/vmbo', 'nask1-vmbo', ['0173'], VMBO],
  ['SK/havo', 'scheikunde-havo', ['1028'], ['havo']],
  ['SK/vwo', 'scheikunde-vwo', ['1028'], ['vwo']],
  ['NASK2/vmbo', 'nask2-vmbo', ['0174'], GLTL],
  ['BIO/havo', 'biologie-havo', ['1018'], ['havo']],
  ['BIO/vwo', 'biologie-vwo', ['1018'], ['vwo']],
  ['BIO/vmbo', 'biologie-vmbo', ['0191'], VMBO],
  ['ANW/havo', 'anw-havo', ['0301'], ['havo']],
  ['ANW/vwo', 'anw-vwo', ['0301'], ['vwo']],
  ['NLT/havo', 'nlt-havo', ['1035'], ['havo']],
  ['NLT/vwo', 'nlt-vwo', ['1035'], ['vwo']],
  ['INF/havo', 'informatica-havo', ['0161'], ['havo']],
  ['Inf/vwo', 'informatica-vwo', ['0161'], ['vwo']],
  ['IT/vmbo', 'informatietechnologie-vmbo', ['1128'], GLTL],
  // Mens en maatschappij
  ['AK/havo', 'aardrijkskunde-havo', ['0131'], ['havo']],
  ['AK/vwo', 'aardrijkskunde-vwo', ['0131'], ['vwo']],
  ['AK/vmbo', 'aardrijkskunde-vmbo', ['0131'], VMBO],
  ['GS/havo', 'geschiedenis-havo', ['1021'], ['havo']],
  ['GS/vwo', 'geschiedenis-vwo', ['1021'], ['vwo']],
  ['GS/vmbo', 'geschiedenis-vmbo', ['0125'], VMBO],
  ['EC/havo', 'economie-havo', ['1022'], ['havo']],
  ['EC/vwo', 'economie-vwo', ['1022'], ['vwo']],
  ['EC/vmbo', 'economie-vmbo', ['0233'], VMBO],
  ['BE/havo', 'bedrijfseconomie-havo', ['0400'], ['havo']],
  ['BE/vwo', 'bedrijfseconomie-vwo', ['0400'], ['vwo']],
  ['ML/havo', 'maatschappijleer-havo', ['1019'], ['havo']],
  ['ML/vwo', 'maatschappijleer-vwo', ['1019'], ['vwo']],
  ['ML/vmbo', 'maatschappijleer-vmbo', ['0322'], VMBO],
  ['MAW/havo', 'maatschappijwetenschappen-havo', ['1034'], ['havo']],
  ['MAW/vwo', 'maatschappijwetenschappen-vwo', ['1034'], ['vwo']],
  ['MK/vmbo', 'maatschappijkunde-vmbo', ['1127'], VMBO],
  ['FI/havo', 'filosofie-havo', ['0311'], ['havo']],
  ['FI/vwo', 'filosofie-vwo', ['0311'], ['vwo']],
  // Kunst
  ['CKV/havo', 'ckv-havo', ['1020'], ['havo']],
  ['CKV/vwo', 'ckv-vwo', ['1020'], ['vwo']],
  ['KV/vmbo', 'kunstvakken-ckv-vmbo', ['1130'], VMBO],
  ['KUA/havo', 'kunst-algemeen-havo', ['1029'], ['havo']],
  ['KUA/vwo', 'kunst-algemeen-vwo', ['1029'], ['vwo']],
  ['KUBV/havo', 'kunst-beeldende-vormgeving-havo', ['1030'], ['havo']],
  ['KUBV/vwo', 'kunst-beeldende-vormgeving-vwo', ['1030'], ['vwo']],
  ['KUMU/havo', 'kunst-muziek-havo', ['1031'], ['havo']],
  ['KUMU/vwo', 'kunst-muziek-vwo', ['1031'], ['vwo']],
  ['KUDR/havo', 'kunst-drama-havo', ['1032'], ['havo']],
  ['KUDR/vwo', 'kunst-drama-vwo', ['1032'], ['vwo']],
  ['KUDA/havo', 'kunst-dans-havo', ['1033'], ['havo']],
  ['KUDA/vwo', 'kunst-dans-vwo', ['1033'], ['vwo']],
  ['MU/havo', 'muziek-havo', ['0260'], ['havo']],
  ['MU/vwo', 'muziek-vwo', ['0260'], ['vwo']],
  ['MU/vmbo', 'muziek-vmbo', ['0413'], GLTL],
  ['THT/T/havo', 'tekenen-havo', ['0270'], ['havo']],
  ['THT/T/vwo', 'tekenen-vwo', ['0270'], ['vwo']],
  ['THT/H/havo', 'handvaardigheid-havo', ['1036'], ['havo']],
  ['THT/H/vwo', 'handvaardigheid-vwo', ['1036'], ['vwo']],
  ['THT/TV/havo', 'textiele-vormgeving-havo', ['1037'], ['havo']],
  ['THT/TV/vwo', 'textiele-vormgeving-vwo', ['1037'], ['vwo']],
  // One programme for the six "beeldende vakken" codes.
  ['BV/vmbo', 'beeldende-vorming-vmbo', ['0417', '0418', '0419', '0420', '0421', '0422'], GLTL],
  ['DR/vmbo', 'drama-vmbo', ['0415'], GLTL],
  ['DA/vmbo', 'dans-vmbo', ['0414'], GLTL],
  // Bewegen
  ['LO/havo', 'lichamelijke-opvoeding-havo', ['0353'], ['havo']],
  ['LO/V', 'lichamelijke-opvoeding-vwo', ['0353'], ['vwo']],
  ['LO1/vmbo', 'lichamelijke-opvoeding-vmbo', ['0353'], VMBO],
  ['LO2/vmbo', 'lichamelijke-opvoeding-2-vmbo', ['0352'], GLTL],
  ['BSM/havo', 'bsm-havo', ['1038'], ['havo']],
  ['BSM/vwo', 'bsm-vwo', ['1038'], ['vwo']],
];

/** Programmes of the dataset that do not ship, with the reason. */
export const WEGGELATEN = {
  'MO/havo': 'management en organisatie: last exams in 2020, no longer in the regeling',
  'MO/vwo': 'management en organisatie: last exams in 2021, no longer in the regeling',
};

/**
 * First (`vanaf`) and last (`tm`) examenjaar, by our id; not a field in the dataset. Only the
 * years of Bijlage VI, where the last one is that of the bezemexamen (examenprogramma.test.mjs
 * compares them). No entry: no first or last examenjaar known.
 */
export const EXAMENJAREN = {
  'bedrijfseconomie-havo': { vanaf: 2020 },
  'bedrijfseconomie-vwo': { vanaf: 2021 },
  'informatietechnologie-vmbo': { vanaf: 2017 },
  'kunstvakken-ckv-vmbo': { vanaf: 2019 },
  'maatschappijkunde-vmbo': { vanaf: 2017 },
  'wiskunde-vmbo': { tm: 2029 },
};

/**
 * Domein codes the dataset numbers through (`TU/8`), by SLO's prefix of the domein; the codes
 * are those of the regeling, bijlage 2 (`MVT/V/1`). The others are `<vak>/<n>` = K<n>.
 */
export const DOMEINCODES = {
  'TU/8': 'V1',
  'TU/9': 'V3',
  'TU/10': 'V4',
  'TU/11': 'V5',
  'AR/7': 'V1',
  'AR/8': 'V3',
  'AR/9': 'V4',
  'AR/10': 'V5',
  'SP/7': 'V1',
  'SP/8': 'V3',
  'SP/9': 'V4',
  'SP/10': 'V5',
  // Informatietechnologie has no kern and verrijking.
  'IT/1': '1',
  'IT/2': '2',
  'IT/3': '3',
  'IT/4': '4',
  'IT/5': '5',
  'IT/6': '6',
  'IT/7': '7',
};

/**
 * Ids that left programmas.json on purpose, with the reason. The generator stops at any other id
 * of the shipped file that is gone (review M5.2 m5), as a school may have linked to it. The list
 * starts with the ones after the M5.2 catalogue; no version with these ids was released.
 */
export const VERDWENEN = {
  '27da1419-7ee6-4e5e-ad78-15f07b790852': 'economie-vwo I 9b: part of 9 (M5 decision 93)',
  '19657a9f-fb5a-448c-9d0d-3014158690cb':
    'kunst-algemeen-vwo B2 4: a duplicate of B3 4 (M5 decision 93)',
  '036517fa-4862-4f53-a23f-db587d4f98b5': 'fries-havo A 1e: not in the law (M5 decision 94)',
  'dc4d27a5-bf22-4aa9-925c-de65fc9a0fb2': 'fries-vwo A 1e: not in the law (M5 decision 94)',
  '18f5a453-4fb1-46d7-a061-26f8027a6eca': 'anw-havo A1 2: a duplicate (M5 decision 94)',
  '29481f58-b58f-4d5e-91da-9ce7c5503ad3': 'anw-havo A3 4: a duplicate (M5 decision 94)',
  '5ce89771-39ad-470f-a8b2-6e3e64ad5d92': 'anw-havo A3 5: a duplicate (M5 decision 94)',
  '9afa9aad-022a-4f98-9400-1818cc4d8c85': 'anw-havo C2 13: a duplicate (M5 decision 94)',
};
