#!/usr/bin/env python3
"""Lets a vitest file talk to a disposable local PostgreSQL. One JSON object per line, in and out.

Started by test/first-visit/pg/bridge.ts, never by hand. Needs PGFIX_DIR, the directory that holds
pgfix.py. The database is created on start and dropped when stdin closes, so a killed test run
cleans up too. Several sessions run at once, one thread each, so two requests can really race.

  {"id":1,"op":"sql","sql":"..."}                          as the fixture owner, rows back as JSON
  {"id":2,"op":"migration","suffix":"..."}                 load one repo migration
  {"id":3,"op":"request","role":"anon","sub":"","sql":".."} one transaction as an API role
"""
import json
import os
import queue
import re
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SESSIONS = 6
ROLES = {'anon', 'authenticated', 'service_role'}

folder = os.environ.get('PGFIX_DIR', '')
if not (Path(folder) / 'pgfix.py').is_file():
    sys.exit('PGFIX_DIR must name the directory that holds pgfix.py (path-b/bin on this machine).')
sys.path.insert(0, folder)
import pgfix  # noqa: E402

out_lock = threading.Lock()


def reply(message):
    with out_lock:
        sys.stdout.write(json.dumps(message) + '\n')
        sys.stdout.flush()


def failure(error):
    """pgfix raises AssertionError('<SQLSTATE>: ERROR:  message')."""
    text = str(error)
    found = re.match(r'^([0-9A-Z]{5}): (?:[A-Z]+: +)?(.*)$', text, re.S)
    code, message = found.groups() if found else ('XXXXX', text)
    return {'code': code, 'message': message.split('\n')[0]}


def quoted(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    with pgfix.database() as db:
        owner = db.client()
        pool = queue.Queue()
        for _ in range(SESSIONS):
            pool.put(db.client())

        def run(job):
            try:
                if job['op'] == 'sql':
                    return {'rows': owner.rows(job['sql'])}
                if job['op'] == 'migration':
                    return {'rows': [[db.migration(owner, job['suffix'], ROOT)]]}
                if job['role'] not in ROLES:
                    raise ValueError('unknown role')
                session = pool.get()
                try:
                    session.q('begin')
                    try:
                        session.q(
                            f"select set_config('request.jwt.claim.sub', {quoted(job['sub'])}, true),"
                            f" set_config('request.jwt.claim.role', {quoted(job['role'])}, true)")
                        session.q('set local role ' + job['role'])
                        rows = session.rows(job['sql'])
                        session.q('commit')
                        return {'rows': rows}
                    except BaseException:
                        session.q('rollback')
                        raise
                finally:
                    pool.put(session)
            except Exception as error:  # reported to the test, which decides
                return {'error': failure(error)}

        def handle(job):
            reply({'id': job['id'], **run(job)})

        reply({'ready': True})
        # The owner session is shared, so setup runs on one thread. Requests get their own.
        with ThreadPoolExecutor(1) as setup, ThreadPoolExecutor(SESSIONS) as requests:
            for line in sys.stdin:
                job = json.loads(line)
                (requests if job['op'] == 'request' else setup).submit(handle, job)


if __name__ == '__main__':
    main()
