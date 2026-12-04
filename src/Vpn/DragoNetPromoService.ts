import {createMMKV, type MMKV} from 'react-native-mmkv';
import {initialDragoNetPromoState, normalizeDragoNetPromoState, recordDragoNetPromoImpression, shouldShowDragoNetPromo, type DragoNetPromoState} from './DragoNetPromoPolicy';
import {partnerPromos, testPartnerPromo, type PartnerPromo} from './PartnerPromo';

export type DragoNetPromoOpportunity = {
  readonly selected: boolean;
  readonly partner?: PartnerPromo;
  counted: boolean;
};

const STATE_KEY = 'cycle';
const promoStorage = createMMKV({id: 'mpeiapp-dragonet-promo'});

export class DragoNetPromoService {
  constructor(
    private readonly storage: Pick<MMKV, 'getString' | 'set'> = promoStorage,
    private readonly partners: readonly PartnerPromo[] = [],
    private readonly partnerStateKey = 'partner-cycle',
  ) {}

  getState(): DragoNetPromoState {
    const raw = this.storage.getString(STATE_KEY);
    let state = initialDragoNetPromoState();
    try { if (raw) state = normalizeDragoNetPromoState(JSON.parse(raw)); } catch { /* Reset malformed data. */ }
    if (raw !== JSON.stringify(state)) this.storage.set(STATE_KEY, JSON.stringify(state));
    return state;
  }

  private getPartnerQueue() {
    let saved: unknown;
    try { saved = JSON.parse(this.storage.getString(this.partnerStateKey) ?? '[]'); } catch { saved = []; }
    const remaining = new Map([...this.partners].sort((a, b) => b.primaryProbability - a.primaryProbability)
      .map(partner => [partner.id, partner]));
    const queue: {partner: PartnerPromo; state: DragoNetPromoState}[] = [];
    if (Array.isArray(saved)) {
      for (const entry of saved) {
        const partner = remaining.get(entry?.id);
        if (!partner) continue;
        queue.push({partner, state: normalizeDragoNetPromoState(entry.state)});
        remaining.delete(partner.id);
      }
    }
    for (const partner of remaining.values()) queue.push({partner, state: initialDragoNetPromoState()});
    return queue;
  }

  createOpportunity(random = Math.random(), partnerRandom = Math.random): DragoNetPromoOpportunity {
    if (shouldShowDragoNetPromo(this.getState(), random)) return {selected: true, counted: false};
    const winner = this.getPartnerQueue().find(({partner, state}) =>
      shouldShowDragoNetPromo(state, partnerRandom(), partner.primaryProbability, partner.reducedProbability));
    return winner ? {selected: true, partner: winner.partner, counted: false} : {selected: false, counted: false};
  }

  recordImpression(opportunity: DragoNetPromoOpportunity): boolean {
    if (!opportunity.selected || opportunity.counted) return false;
    // MMKV reads/writes are synchronous: separate components cannot lose increments.
    if (opportunity.partner) {
      const queue = this.getPartnerQueue();
      const index = queue.findIndex(({partner}) => partner.id === opportunity.partner?.id);
      if (index < 0) return false;
      const entry = queue.splice(index, 1)[0]!;
      queue.push({...entry, state: recordDragoNetPromoImpression(entry.state)});
      this.storage.set(this.partnerStateKey, JSON.stringify(queue.map(({partner, state}) => ({id: partner.id, state}))));
    } else {
      this.storage.set(STATE_KEY, JSON.stringify(recordDragoNetPromoImpression(this.getState())));
    }
    opportunity.counted = true;
    return true;
  }
}

// Separate from BARS account storage so the device-wide cycle survives logout.
export const dragoNetPromoService = new DragoNetPromoService(promoStorage, partnerPromos);
export const testPartnerPromoService = new DragoNetPromoService(promoStorage, [testPartnerPromo], 'test-partner-cycle');
