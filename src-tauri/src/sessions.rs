//! A paged result belongs to its originating task until the client closes or cancels it.
use std::{
    collections::{HashMap, hash_map::Entry},
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
};

use muller_core::CancellationToken;

use crate::sync::lock_unpoisoned;

#[derive(Debug)]
enum Task<S> {
    Running(CancellationToken),
    Ready(S),
}

#[derive(Debug)]
pub(crate) struct Sessions<S> {
    next_id: AtomicU64,
    tasks: Mutex<HashMap<u64, Task<S>>>,
}

impl<S> Default for Sessions<S> {
    fn default() -> Self {
        Self {
            next_id: AtomicU64::default(),
            tasks: Mutex::default(),
        }
    }
}

impl<S> Sessions<S> {
    pub(crate) fn begin(&self) -> (u64, CancellationToken) {
        let id = self
            .next_id
            .fetch_add(1, Ordering::Relaxed)
            .saturating_add(1);
        let token = CancellationToken::default();
        lock_unpoisoned(&self.tasks).insert(id, Task::Running(token.clone()));
        (id, token)
    }

    pub(crate) fn cancel(&self, id: u64) -> bool {
        let mut tasks = lock_unpoisoned(&self.tasks);
        if let Some(Task::Running(token)) = tasks.get(&id) {
            token.cancel();
            return true;
        }
        let removed = tasks.remove(&id);
        drop(tasks);
        removed.is_some()
    }

    pub(crate) fn finish(&self, id: u64) {
        let mut tasks = lock_unpoisoned(&self.tasks);
        if matches!(tasks.get(&id), Some(Task::Running(_))) {
            tasks.remove(&id);
        }
    }

    pub(crate) fn complete(&self, id: u64, session: S) -> bool {
        let mut tasks = lock_unpoisoned(&self.tasks);
        if let Entry::Occupied(mut task) = tasks.entry(id)
            && matches!(task.get(), Task::Running(token) if !token.is_cancelled())
        {
            task.insert(Task::Ready(session));
            true
        } else {
            false
        }
    }

    pub(crate) fn close(&self, id: u64) -> bool {
        let mut tasks = lock_unpoisoned(&self.tasks);
        let removed = if matches!(tasks.get(&id), Some(Task::Ready(_))) {
            tasks.remove(&id)
        } else {
            None
        };
        drop(tasks);
        removed.is_some()
    }

    pub(crate) fn get(&self, id: u64) -> Option<S>
    where
        S: Clone,
    {
        match lock_unpoisoned(&self.tasks).get(&id) {
            Some(Task::Ready(session)) => Some(session.clone()),
            _ => None,
        }
    }

    #[cfg(test)]
    pub(crate) fn store(&self, id: u64, session: S) {
        lock_unpoisoned(&self.tasks).insert(id, Task::Ready(session));
    }
}
