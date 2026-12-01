import type { StageDef } from './data/maps';
import type { MapEntityState } from './types/MapEntity.type';

export type HeadlessMarbleConfig = {
  id: number;
  x: number;
  y: number;
  weight: number;
};

export interface IPhysics {
  init(): Promise<void>;

  clear(): void;

  clearMarbles(): void;

  createStage(stage: StageDef): void;

  createMarble(id: number, x: number, y: number): void;

  shakeMarble(id: number): void;

  removeMarble(id: number): void;

  getMarblePosition(id: number): { x: number; y: number; angle: number };

  getEntities(): MapEntityState[];

  impact(id: number): void;

  start(): void;

  step(deltaSeconds: number): void;

  setSeed?(seed: number | null): void;

  simulateRanking?(
    stage: StageDef,
    marbles: HeadlessMarbleConfig[],
    useSkills: boolean,
    seed: number,
    stopAtCount: number
  ): number[];
}
