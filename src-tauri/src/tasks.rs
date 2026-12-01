//! Deduplication and disk-space scans each keep only their most recent task.
use std::sync::Mutex;

use muller_core::CancellationToken;

use crate::sync::lock_unpoisoned;

#[derive(Debug, Default)]
pub(crate) struct LatestTask {
    state: Mutex<LatestTaskState>,
}

#[derive(Debug, Default)]
struct LatestTaskState {
    last_id: u64,
    active: Option<CancellationToken>,
}

impl LatestTask {
    pub(crate) fn begin(&self) -> (u64, CancellationToken) {
        let mut state = lock_unpoisoned(&self.state);
        let token = CancellationToken::default();
        if let Some(previous) = state.active.replace(token.clone()) {
            previous.cancel();
        }
        state.last_id = state.last_id.saturating_add(1);
        (state.last_id, token)
    }

    pub(crate) fn cancel(&self, id: u64) -> bool {
        let state = lock_unpoisoned(&self.state);
        if state.last_id == id
            && let Some(token) = &state.active
        {
            token.cancel();
            return true;
        }
        false
    }

    pub(crate) fn finish(&self, id: u64) {
        let mut state = lock_unpoisoned(&self.state);
        if state.last_id == id {
            state.active = None;
        }
    }
}
