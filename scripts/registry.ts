/**
 * Node tarafi simulasyon kaydi. Yeni bir simulasyon turu (domino, eleme
 * yarisi, spiral kule ...) eklemek icin SimulationProducer uygulayip buraya
 * ekleyin ve src/Root.tsx icine kompozisyonunu kaydedin.
 */
import type { SimulationProducer } from "../src/core/types";
import { durabilityProducer } from "../src/sims/durability-lab/producer";
import { lastBallProducer } from "../src/sims/last-ball-standing/producer";
import { marbleRaceProducer } from "../src/sims/marble-race/producer";

export const PRODUCERS: Record<string, SimulationProducer<any>> = {
  [marbleRaceProducer.id]: marbleRaceProducer,
  [lastBallProducer.id]: lastBallProducer,
  [durabilityProducer.id]: durabilityProducer,
};
