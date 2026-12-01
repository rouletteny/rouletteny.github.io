import Box2DFactory from 'box2d-wasm';
import { STUCK_DELAY } from './data/constants';
import type { StageDef } from './data/maps';
import type { HeadlessMarbleConfig, IPhysics } from './IPhysics';
import type { MapEntity, MapEntityState } from './types/MapEntity.type';
import { createRng, deriveSeed } from './utils/rng';

export class Box2dPhysics implements IPhysics {
  private Box2D!: typeof Box2D & EmscriptenModule;
  private gravity!: Box2D.b2Vec2;
  private world!: Box2D.b2World;

  private marbleMap: { [id: number]: Box2D.b2Body } = {};
  private shakeRngs: { [id: number]: () => number } = {};
  private seed: number | null = null;
  private entities: ({ body: Box2D.b2Body } & MapEntityState)[] = [];

  private deleteCandidates: Box2D.b2Body[] = [];

  setSeed(seed: number | null): void {
    this.seed = seed;
  }

  private initWithModule(box2dModule: typeof Box2D & EmscriptenModule): void {
    this.Box2D = box2dModule;
    this.gravity = new this.Box2D.b2Vec2(0, 10);
    this.world = new this.Box2D.b2World(this.gravity);
  }

  private dispose(): void {
    this.clearMarbles();
    this.clearEntities();
    this.deleteCandidates = [];
    if (this.world) {
      this.Box2D.destroy(this.world);
    }
    if (this.gravity) {
      this.Box2D.destroy(this.gravity);
    }
  }

  async init(): Promise<void> {
    this.Box2D = await Box2DFactory();
    this.gravity = new this.Box2D.b2Vec2(0, 10);
    this.world = new this.Box2D.b2World(this.gravity);
    console.log('box2d ready');
  }

  clear(): void {
    this.clearMarbles();
    this.clearEntities();
    this.deleteCandidates = [];
    if (this.world) {
      this.Box2D.destroy(this.world);
      this.world = new this.Box2D.b2World(this.gravity);
    }
  }

  clearMarbles(): void {
    Object.values(this.marbleMap).forEach((body) => {
      this.world.DestroyBody(body);
    });
    this.marbleMap = {};
    this.shakeRngs = {};
  }

  createStage(stage: StageDef): void {
    this.createEntities(stage.entities);
  }

  createEntities(entities?: MapEntity[]) {
    if (!entities) return;

    const bodyTypes = {
      static: this.Box2D.b2_staticBody,
      kinematic: this.Box2D.b2_kinematicBody,
    } as const;

    entities.forEach((entity) => {
      const bodyDef = new this.Box2D.b2BodyDef();
      bodyDef.set_type(bodyTypes[entity.type]);
      const body = this.world.CreateBody(bodyDef);

      const fixtureDef = new this.Box2D.b2FixtureDef();
      fixtureDef.set_density(entity.props.density);
      fixtureDef.set_restitution(entity.props.restitution);

      let shape;
      switch (entity.shape.type) {
        case 'box':
          shape = new this.Box2D.b2PolygonShape();
          shape.SetAsBox(entity.shape.width, entity.shape.height, 0, entity.shape.rotation);
          fixtureDef.set_shape(shape);
          body.CreateFixture(fixtureDef);
          break;
        case 'polyline':
          shape = new this.Box2D.b2EdgeShape();
          for (let i = 0; i < entity.shape.points.length - 1; i++) {
            const p1 = entity.shape.points[i];
            const p2 = entity.shape.points[i + 1];
            const v1 = new this.Box2D.b2Vec2(p1[0], p1[1]);
            const v2 = new this.Box2D.b2Vec2(p2[0], p2[1]);
            const edge = new this.Box2D.b2EdgeShape();
            edge.SetTwoSided(v1, v2);
            body.CreateFixture(edge, 1);
          }
          break;
        case 'circle':
          shape = new this.Box2D.b2CircleShape();
          shape.set_m_radius(entity.shape.radius);
          fixtureDef.set_shape(shape);
          body.CreateFixture(fixtureDef);
          break;
      }

      body.SetAngularVelocity(entity.props.angularVelocity);
      body.SetTransform(new this.Box2D.b2Vec2(entity.position.x, entity.position.y), 0);
      this.entities.push({
        body,
        x: entity.position.x,
        y: entity.position.y,
        angle: 0,
        shape: entity.shape,
        life: entity.props.life ?? -1,
      });
    });
  }

  clearEntities() {
    this.entities.forEach((entity) => {
      this.world.DestroyBody(entity.body);
    });
    this.entities = [];
  }

  createMarble(id: number, x: number, y: number): void {
    const circleShape = new this.Box2D.b2CircleShape();
    circleShape.set_m_radius(0.25);

    const bodyDef = new this.Box2D.b2BodyDef();
    bodyDef.set_type(this.Box2D.b2_dynamicBody);
    const posVec = new this.Box2D.b2Vec2(x, y);
    bodyDef.set_position(posVec);

    const densityRng = this.seed !== null ? createRng(deriveSeed(this.seed, id, 2)) : Math.random;
    this.shakeRngs[id] = this.seed !== null ? createRng(deriveSeed(this.seed, id, 3)) : Math.random;

    const body = this.world.CreateBody(bodyDef);
    body.CreateFixture(circleShape, 1 + densityRng());
    body.SetAwake(false);
    body.SetEnabled(false);
    this.marbleMap[id] = body;

    this.Box2D.destroy(posVec);
    this.Box2D.destroy(bodyDef);
    this.Box2D.destroy(circleShape);
  }

  shakeMarble(id: number): void {
    const body = this.marbleMap[id];
    if (body) {
      const rng = this.shakeRngs[id] ?? Math.random;
      const impulse = new this.Box2D.b2Vec2(rng() * 10 - 5, rng() * 10 - 5);
      body.ApplyLinearImpulseToCenter(impulse, true);
      this.Box2D.destroy(impulse);
    }
  }

  removeMarble(id: number): void {
    const marble = this.marbleMap[id];
    if (marble) {
      this.world.DestroyBody(marble);
      delete this.marbleMap[id];
      delete this.shakeRngs[id];
    }
  }

  getMarblePosition(id: number): { x: number; y: number; angle: number } {
    const marble = this.marbleMap[id];
    if (marble) {
      const pos = marble.GetPosition();
      return { x: pos.x, y: pos.y, angle: marble.GetAngle() };
    } else {
      return { x: 0, y: 0, angle: 0 };
    }
  }

  getEntities(): MapEntityState[] {
    return this.entities.map((entity) => {
      return {
        ...entity,
        angle: entity.body.GetAngle(),
      };
    });
  }

  impact(id: number): void {
    const src = this.marbleMap[id];
    if (!src) return;

    Object.values(this.marbleMap).forEach((body) => {
      if (body === src) return;

      const distVector = new this.Box2D.b2Vec2(body.GetPosition().x, body.GetPosition().y);
      distVector.op_sub(src.GetPosition());
      const distSq = distVector.LengthSquared();

      if (distSq < 100) {
        distVector.Normalize();
        const power = 1 - distVector.Length() / 10;
        distVector.op_mul(power * power * 5);
        body.ApplyLinearImpulseToCenter(distVector, true);
      }
      this.Box2D.destroy(distVector);
    });
  }

  start(): void {
    for (const key in this.marbleMap) {
      const marble = this.marbleMap[key];
      marble.SetAwake(true);
      marble.SetEnabled(true);
    }
  }

  // contact 목록에는 AABB만 겹친 contact도 섞여 있고, 새 contact가 맨 앞에 붙으므로 전체를 순회해야 한다.
  private isTouchingAny(body: Box2D.b2Body): boolean {
    const { getPointer } = this.Box2D;
    for (let edge = body.GetContactList(); getPointer(edge) !== 0; edge = edge.next) {
      if (edge.contact.IsTouching()) return true;
    }
    return false;
  }

  step(deltaSeconds: number): void {
    this.deleteCandidates.forEach((body) => {
      this.world.DestroyBody(body);
    });
    this.deleteCandidates = [];

    this.world.Step(deltaSeconds, 6, 2);

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const entity = this.entities[i];
      if (entity.life > 0) {
        if (this.isTouchingAny(entity.body)) {
          this.deleteCandidates.push(entity.body);
          this.entities.splice(i, 1);
        }
      }
    }
  }

  /**
   * 이미 로드된 Box2D WASM 모듈을 재사용해 헤드리스로 한 판을 미리 돌리고,
   * 골인 순위(구슬 id 배열)를 반환한다.
   */
  simulateRanking(
    stage: StageDef,
    marbles: HeadlessMarbleConfig[],
    useSkills: boolean,
    seed: number,
    stopAtCount: number
  ): number[] {
    const temp = new Box2dPhysics();
    temp.initWithModule(this.Box2D);
    temp.setSeed(seed);

    try {
      temp.createStage(stage);
      // 본 게임과 동일한 Box2D Body 리스트 순서를 유지하기 위해 전달받은 생성 순서 그대로 생성한다
      for (const m of marbles) {
        temp.createMarble(m.id, m.x, m.y);
      }
      temp.start();

      // 매 틱 업데이트는 id 오름차순으로 고정 (본 게임 _updateMarbles 와 동일)
      let alive = marbles
        .slice()
        .sort((a, b) => a.id - b.id)
        .map((m) => {
          const rng = createRng(deriveSeed(seed, m.id, 1));
          const maxCoolTime = 1000 + (1 - m.weight) * 4000;
          return {
            id: m.id,
            lastX: 0,
            lastY: 0,
            stuckTime: 0,
            maxCoolTime,
            coolTime: maxCoolTime * rng(),
            skillRate: 0.2 * m.weight,
            rng,
            finished: false,
          };
        });

      const winners: number[] = [];
      const scheduledRemovals: { id: number; removeAtTick: number }[] = [];
      const STEP_MS = 10;
      const STEP_SEC = STEP_MS / 1000;
      const STUCK_THRESHOLD = 0.00001;
      const MAX_TICKS = 60000;

      for (let tick = 1; tick <= MAX_TICKS; tick++) {
        temp.step(STEP_SEC);

        while (scheduledRemovals.length > 0 && scheduledRemovals[0].removeAtTick <= tick) {
          temp.removeMarble(scheduledRemovals.shift()!.id);
        }

        let anyFinished = false;
        for (const m of alive) {
          const pos = temp.getMarblePosition(m.id);
          const dx = m.lastX - pos.x;
          const dy = m.lastY - pos.y;
          if (dx * dx + dy * dy < STUCK_THRESHOLD) {
            m.stuckTime += STEP_MS;
            if (m.stuckTime > STUCK_DELAY) {
              temp.shakeMarble(m.id);
              m.stuckTime = 0;
            }
          } else {
            m.stuckTime = 0;
          }
          m.lastX = pos.x;
          m.lastY = pos.y;

          if (useSkills) {
            if (m.coolTime > 0) {
              m.coolTime -= STEP_MS;
            }
            if (m.coolTime <= 0) {
              const triggered = m.rng() < m.skillRate;
              m.coolTime = m.maxCoolTime;
              if (triggered) {
                temp.impact(m.id);
              }
            }
          }

          if (pos.y > stage.goalY) {
            winners.push(m.id);
            scheduledRemovals.push({ id: m.id, removeAtTick: tick + 50 });
            m.finished = true;
            anyFinished = true;
          }
        }

        if (anyFinished) {
          alive = alive.filter((m) => !m.finished);
        }

        const early = winners.length > 0 && alive.length === 1;
        const ranked = early ? [...winners, alive[0].id] : winners;
        if (ranked.length >= stopAtCount) {
          return ranked;
        }
      }

      // 타임아웃 안전장치: 남은 구슬은 y 내림차순으로 이어 붙인다
      const remaining = alive
        .map((m) => ({ id: m.id, y: temp.getMarblePosition(m.id).y }))
        .sort((a, b) => b.y - a.y)
        .map((m) => m.id);
      return [...winners, ...remaining];
    } finally {
      temp.dispose();
    }
  }
}
