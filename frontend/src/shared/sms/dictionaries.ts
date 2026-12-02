// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Extraction dictionaries. In production these are built from MySQL master data
 * (clients, equipment_types, materials, work_types, locations) plus
 * extraction_rule_configurations, so new clients/aliases need no code change.
 * The DEFAULT_* values below are the development seed and the test baseline only.
 */

export interface DictEntry {
  id: string;
  label: string;
  aliases: readonly string[];
}

export interface LocationEntry extends DictEntry {
  /** Confirmed address from master data; null means "name known, exact address unconfirmed". */
  confirmedAddress: string | null;
}

export interface ExtractionDictionaries {
  clients: readonly DictEntry[];
  equipment: readonly DictEntry[];
  materials: readonly DictEntry[];
  workTypes: readonly DictEntry[];
  locations: readonly LocationEntry[];
  /** Municipalities used to terminate street names and identify cities. */
  cities: readonly string[];
  /** First names used to spot un-labelled person names (role is never assumed). */
  firstNames: readonly string[];
}

export const DEFAULT_DICTIONARIES: ExtractionDictionaries = {
  // Initial examples from the requirements doc — not a confirmed client register (D-03).
  clients: [
    { id: 'cl-roxboro', label: 'Roxboro', aliases: ['roxboro'] },
    { id: 'cl-demix', label: 'Demix', aliases: ['demix'] },
    { id: 'cl-dash', label: 'Dash', aliases: ['dash'] },
    { id: 'cl-darche', label: 'Darche', aliases: ['darche'] },
    { id: 'cl-loiselle', label: 'Loiselle', aliases: ['loiselle'] },
  ],
  // Labels/aliases are provisional pending office confirmation (D-02).
  equipment: [
    { id: 'eq-3ess-hyb', label: '3 essieux hybride (3-axle hybrid)', aliases: ['3 ess hybride', '3ess hybride', '3 essieux hybride', '3 axle hybrid', '3-axle hybrid', 'hybride 3 ess', 'hybride'] },
    { id: 'eq-3ess', label: '3 essieux (3-axle)', aliases: ['3 essieux', '3 ess', '3ess', 'semi 3ss', '3ss', '3 axle', '3-axle'] },
    { id: 'eq-2ss', label: 'Semi 2 essieux', aliases: ['semi 2ss', '2ss', '2 ess', '2ess', '2 essieux'] },
    { id: 'eq-4ss', label: 'Semi 4 essieux', aliases: ['semi 4ss', '4ss', '4 ess', '4ess', '4 essieux'] },
    { id: 'eq-flowboy', label: 'Flow Boy', aliases: ['flow boy', 'flowboy', 'flow-boy'] },
    { id: 'eq-toile', label: 'Toile', aliases: ['toile', 'benne a toile', 'tarp trailer'] },
    { id: 'eq-10r', label: '10 roues', aliases: ['10 roues', '10roues', '10 wheeler', '10-wheeler', 'dix roues'] },
    { id: 'eq-12r', label: '12 roues', aliases: ['12 roues', '12roues', '12 wheeler', '12-wheeler', 'douze roues'] },
  ],
  materials: [
    { id: 'mat-dolomite', label: 'Dolomite', aliases: ['dolomite'] },
    { id: 'mat-sable', label: 'Sable', aliases: ['sable', 'sand'] },
    { id: 'mat-gravier', label: 'Gravier', aliases: ['gravier', 'gravel'] },
    { id: 'mat-pierre', label: 'Pierre', aliases: ['pierre nette', 'pierre concassee', 'crushed stone'] },
    { id: 'mat-terre', label: 'Terre', aliases: ['terre', 'dirt', 'soil', 'terre vegetale', 'top soil'] },
    { id: 'mat-remblai', label: 'Remblai', aliases: ['remblai', 'fill'] },
    { id: 'mat-roc', label: 'Roc', aliases: ['roc', 'rock'] },
    { id: 'mat-argile', label: 'Argile', aliases: ['argile', 'clay'] },
    { id: 'mat-enrobe', label: 'Enrobé', aliases: ['enrobe', 'asphalt mix'] },
  ],
  workTypes: [
    { id: 'wt-excavation', label: 'Excavation', aliases: ['excavation', 'excaver'] },
    { id: 'wt-asphalte', label: 'Asphalte/Planage', aliases: ['asphalte/planage', 'planage', 'asphalte', 'paving', 'milling'] },
    { id: 'wt-beton', label: 'Béton liquide', aliases: ['beton liquide', 'ready mix', 'ready-mix'] },
    { id: 'wt-groscal', label: 'Gros calibre', aliases: ['gros calibre'] },
    { id: 'wt-neige', label: 'Neige', aliases: ['neige', 'deneigement', 'snow removal', 'snow'] },
    // "Double" is deliberately not auto-matched: it collides with "voyages en double" (double trips).
    { id: 'wt-double', label: 'Double', aliases: [] },
  ],
  // Names only. No addresses are invented: confirmedAddress stays null until entered in master data.
  locations: [
    { id: 'loc-djl-laval', label: 'DJL Laval', aliases: ['djl laval'], confirmedAddress: null },
    { id: 'loc-djl-carignan', label: 'DJL Carignan', aliases: ['djl carignan'], confirmedAddress: null },
  ],
  cities: [
    'Montréal', 'Laval', 'Longueuil', 'Dorval', 'Mercier', 'Valleyfield', 'Salaberry-de-Valleyfield', 'Carignan',
    'Kirkland', 'Pointe-Claire', 'Beaconsfield', 'Lachine', 'LaSalle', 'Verdun', 'Saint-Laurent', 'Anjou',
    'Montréal-Nord', 'Brossard', 'Boucherville', 'Chambly', 'Châteauguay', 'Saint-Constant', 'Candiac',
    'La Prairie', 'Saint-Jean-sur-Richelieu', 'Terrebonne', 'Repentigny', 'Mirabel', 'Blainville', 'Boisbriand',
    'Saint-Jérôme', 'Vaudreuil-Dorion', 'Les Cèdres', 'Beauharnois', 'Sainte-Catherine', 'Delson', 'Varennes',
    'Mascouche', 'Sainte-Julie', 'Granby', 'Saint-Hyacinthe', 'Sherbrooke', 'Québec', 'Lévis', 'Trois-Rivières',
    'Gatineau', 'Drummondville', 'Plattsburgh', 'Champlain', 'Massena',
  ],
  firstNames: [
    'alexis', 'alexandre', 'andre', 'antoine', 'benoit', 'bruno', 'charles', 'christian', 'claude', 'daniel',
    'david', 'denis', 'dominic', 'eric', 'francois', 'frederic', 'gabriel', 'guillaume', 'guy', 'jacques',
    'jean', 'jonathan', 'julien', 'kevin', 'louis', 'luc', 'marc', 'martin', 'mathieu', 'maxime', 'michel',
    'nicolas', 'olivier', 'patrick', 'philippe', 'pierre', 'pietro', 'rene', 'richard', 'robert', 'sebastien',
    'simon', 'stephane', 'steve', 'sylvain', 'vincent', 'yves', 'marie', 'julie', 'isabelle', 'nathalie',
    'sophie', 'karine', 'chantal', 'genevieve', 'catherine', 'melanie', 'john', 'mike', 'michael', 'james', 'paul',
    'mark', 'chris', 'tom', 'joe', 'charlie', 'sam',
  ],
};
