//! The physics world shared by the recorder and by honest throws.
use crate::rng::Rng;
use crate::{BALL_R, Block, F, GRAVITY, HIT, Hit, Pose, ball_y};
use rapier3d::prelude::*;

/// An empty table.
pub fn table(steps_per_second: usize) -> PhysicsWorld {
    let mut world = PhysicsWorld::new();
    world.gravity = Vec3::new(0.0, -GRAVITY, 0.0);
    world.integration_parameters.dt = 1.0 / steps_per_second as f32;
    let top = Vec3::new(0.0, -5.0, 0.0);
    world.insert_collider(ColliderBuilder::cuboid(400.0, 5.0, 400.0).translation(top).friction(0.6).restitution(0.3), None);
    world
}

pub fn add_block(world: &mut PhysicsWorld, at: &Pose) -> RigidBodyHandle {
    let pose = Pose3::from_parts(Vec3::from_array(at.p), Rotation::from_array(at.q).normalize());
    let body = world.insert_body(RigidBodyBuilder::dynamic().pose(pose));
    world.insert_collider(ColliderBuilder::cuboid(0.5, 0.5, 0.5).friction(0.6).restitution(0.3), Some(body));
    body
}

pub fn pose_of(world: &PhysicsWorld, body: RigidBodyHandle) -> Pose {
    let b = &world.bodies[body];
    Pose { p: b.translation().to_array(), q: b.rotation().to_array() }
}

/// The kick that sends a block flying: a push in some direction, up, and a random spin.
#[derive(Clone, Copy, Debug)]
pub struct Kick {
    pub push: Vec3,
    pub spin: Vec3,
}

impl Kick {
    /// The ranges every hop in the library was made with. Honest throws use `short`.
    pub fn short(rng: &mut Rng) -> Self {
        let (along, up) = (rng.range(0.0, 15.0), rng.range(17.0, 42.0));
        Self::random(rng, along, up)
    }
    pub fn long(rng: &mut Rng) -> Self {
        let (along, up) = (rng.range(17.0, 62.0), rng.range(26.0, 44.0));
        Self::random(rng, along, up)
    }
    fn random(rng: &mut Rng, along: f32, up: f32) -> Self {
        let (dir, around, y) = (rng.range(0.0, std::f32::consts::TAU), rng.range(0.0, std::f32::consts::TAU), rng.range(-1.0, 1.0));
        let (speed, side) = (rng.range(4.0, 26.0), (1.0 - y * y).sqrt());
        Kick {
            push: Vec3::new(along * dir.cos(), up, along * dir.sin()),
            spin: Vec3::new(side * around.cos(), y, side * around.sin()) * speed,
        }
    }
    pub fn give(&self, world: &mut PhysicsWorld, body: RigidBodyHandle) {
        let b = &mut world.bodies[body];
        b.set_linvel(self.push, true);
        b.set_angvel(self.spin, true);
    }
}

/// No cheating: each block on the table gets an ordinary random kick when the shock reaches it.
/// Nothing is chosen, nothing knows the name, and everything can hit everything, the ball included.
/// Returns `F` poses for each block, one block after the other.
pub fn honest(blocks: &[Block], hit: Hit, seed: u64) -> Vec<Pose> {
    const STEPS: usize = 8;
    let mut rng = Rng::new(seed);
    let mut world = table(60 * STEPS);
    let bodies: Vec<_> = blocks.iter().map(|b| add_block(&mut world, &Pose::flat(b.x, b.z, b.yaw))).collect();
    let ball_at = |f: f32| Vec3::new(hit.x, ball_y(f), hit.z);
    let ball = world.insert_body(RigidBodyBuilder::kinematic_position_based().translation(ball_at(0.0)));
    world.insert_collider(ColliderBuilder::ball(BALL_R).friction(0.4).restitution(0.2), Some(ball));
    let jumps: Vec<_> = blocks.iter().map(|b| hit.reaches(b.x, b.z) + rng.below(7)).collect();
    let all_jumped = jumps.iter().copied().max().unwrap_or(HIT) + 20;

    let mut out = vec![Pose::default(); blocks.len() * F];
    for f in 0..F {
        for (i, body) in bodies.iter().enumerate() {
            out[i * F + f] = pose_of(&world, *body);
            if jumps[i] == f {
                Kick::short(&mut rng).give(&mut world, *body);
            }
        }
        if f > all_jumped && bodies.iter().all(|b| world.bodies[*b].is_sleeping()) {
            for path in out.chunks_exact_mut(F) {
                let rest = path[f];
                path[f..].fill(rest);
            }
            break;
        }
        for s in 1..=STEPS {
            world.bodies[ball].set_next_kinematic_translation(ball_at(f as f32 + s as f32 / STEPS as f32));
            world.step();
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn honest_throws_are_repeatable_and_stay_out_of_the_ball() {
        let blocks: Vec<_> = (0..40).map(|i| Block { x: (i % 8) as f32 * 3.0 - 10.0, z: (i / 8) as f32 * 3.0 - 6.0, yaw: 0.3 }).collect();
        let hit = Hit { x: 0.5, z: 10.0 };
        let a = honest(&blocks, hit, 5);
        assert_eq!(a, honest(&blocks, hit, 5));
        assert_ne!(a, honest(&blocks, hit, 6));
        assert_eq!(a.len(), 40 * F);
        for path in a.chunks_exact(F) {
            for (f, pose) in path.iter().enumerate() {
                assert!(pose.distance_to([hit.x, ball_y(f as f32), hit.z]) > BALL_R - 0.1);
            }
            assert!(path[F - 1].p[1] > 0.45, "nothing sinks into the table");
        }
    }
}
