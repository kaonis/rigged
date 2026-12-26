//! The browser's door to the Rust library: plain functions over one shared piece of memory.
//!
//! The page writes 32-bit floats: `hit x, z`, the 16 numbers of the camera matrix, then `x, z, qx, qy, qz, qw`
//! for each block, then `x, z` for each spot, then the side wanted on top in each spot. It gets back: `count, filled, strays, crashes, plans made`, then `kind, block` and the
//! turn of the paint (`qx qy qz qw`) for each block (`block` is -1 for one that came from outside), then 300 frames of `x y z  qx qy qz qw` for each block.
use rigged_core::cube::{Turn, times, undo};
use rigged_core::hops::Library;
use rigged_core::planner::{Kind, Planner, Request};
use rigged_core::{Block, Hit, Pose, View, physics};
use std::cell::RefCell;

thread_local! {
    static PLANNER: RefCell<Option<Planner>> = const { RefCell::new(None) };
    static RESULT: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
}

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    /// Milliseconds, from the page's clock.
    safe fn now() -> f64;
}

const HEAD: usize = 18;

/// Room for `bytes` bytes, aligned for floats. Give it back with [`release`].
#[unsafe(no_mangle)]
pub extern "C" fn reserve(bytes: usize) -> *mut u32 {
    let room = vec![0u32; bytes.div_ceil(4)].into_boxed_slice();
    Box::into_raw(room).cast()
}

/// # Safety
/// `at` must come from [`reserve`] with the same number of bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn release(at: *mut u32, bytes: usize) {
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(at, bytes.div_ceil(4))) });
}

/// Reads the hop file. Returns 1 if it is fine and 0 if it is damaged.
///
/// # Safety
/// `at` must point to `bytes` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn load(at: *const u8, bytes: usize) -> u32 {
    let file = unsafe { std::slice::from_raw_parts(at, bytes) };
    let Ok(lib) = Library::unpack(file) else { return 0 };
    PLANNER.set(Some(Planner::new(lib)));
    1
}

/// # Safety
/// `at` must point to the floats described at the top of this file.
unsafe fn read<'a>(at: *const f32, blocks: usize, spots: usize) -> (Hit, View, Vec<Block>, &'a [[f32; 2]], Vec<u8>) {
    let all = unsafe { std::slice::from_raw_parts(at, HEAD + blocks * 6 + spots * 3) };
    let (table, letters) = all[HEAD..].split_at(blocks * 6);
    let (letters, sides) = letters.split_at(spots * 2);
    let table = table.as_chunks::<6>().0.iter().map(|b| Block { x: b[0], z: b[1], q: [b[2], b[3], b[4], b[5]] }).collect();
    (Hit { x: all[0], z: all[1] }, View(all[2..HEAD].try_into().unwrap()), table, letters.as_chunks::<2>().0, sides.iter().map(|s| *s as u8).collect())
}

fn answer(head: [usize; 5], info: impl Iterator<Item = (f32, f32, Turn)>, frames: &[Pose]) -> *const f32 {
    RESULT.with_borrow_mut(|out| {
        out.clear();
        out.reserve(5 + head[0] * 6 + frames.len() * 7);
        out.extend(head.map(|v| v as f32));
        info.for_each(|(kind, block, turn)| {
            out.extend([kind, block]);
            out.extend(turn);
        });
        frames.iter().for_each(|f| {
            out.extend(f.p);
            out.extend(f.q);
        });
        out.as_ptr()
    })
}

/// Plans a throw. The answer stays valid until the next call.
///
/// # Safety
/// See [`read`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn plan(at: *const f32, blocks: usize, spots: usize, seed: u32, budget_ms: f64, crashes: usize) -> *const f32 {
    let (hit, view, table, spots, sides) = unsafe { read(at, blocks, spots) };
    PLANNER.with_borrow(|p| {
        let Some(p) = p else { return std::ptr::null() };
        let (plan, made) = p.plan(&Request { blocks: &table, spots, sides: &sides, hit, view, seed: seed as u64 }, budget_ms, crashes, now);
        let kind = |k| match k {
            Kind::Hop => 0.0,
            Kind::Out => 1.0,
            Kind::In => 2.0,
            Kind::Crash => 3.0,
            Kind::Stay => 4.0,
        };
        let info = plan.info.iter().map(|i| (kind(i.kind), i.block.map_or(-1.0, |b| b as f32), i.turn));
        answer([plan.info.len(), plan.filled, plan.stray, plan.count(Kind::Crash), made], info, &plan.frames)
    })
}

/// The same throw without choosing anything. Same answer, with every block marked as kind 5.
///
/// # Safety
/// See [`read`].
#[unsafe(no_mangle)]
pub unsafe extern "C" fn honest(at: *const f32, blocks: usize, seed: u32) -> *const f32 {
    let (hit, _, table, _, _) = unsafe { read(at, blocks, 0) };
    let frames = physics::honest(&table, hit, seed as u64);
    answer([blocks, 0, 0, 0, 1], table.iter().enumerate().map(|(i, b)| (5.0, i as f32, times(undo(b.pose().q), b.q))), &frames)
}
