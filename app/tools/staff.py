#!/usr/bin/env python3
"""Staff accounts for the console. Run from the project folder, on the machine that holds the database.

  python3 app/tools/staff.py add <username>      create an account, or reset its password (you type the password)
  python3 app/tools/staff.py remove <username>   delete an account and sign it out everywhere
  python3 app/tools/staff.py list                show the accounts

The password is typed at a prompt, never passed on the command line, so it stays out of shell history.
Set RS_DB to use another database file.
"""
import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.staff.auth import MIN_PASSWORD, create_staff, list_staff, remove_staff  # noqa: E402
from backend.core.config import ApiError  # noqa: E402
from backend.core.db import init_db  # noqa: E402


def ask_password():
    while True:
        pw = getpass.getpass(f"New password (at least {MIN_PASSWORD} characters): ")
        if len(pw) < MIN_PASSWORD:
            print("Too short, try again.")
            continue
        if getpass.getpass("Type it again: ") != pw:
            print("The two passwords do not match, try again.")
            continue
        return pw


def main(argv):
    if len(argv) < 2 or argv[1] not in ("add", "remove", "list") or (argv[1] != "list" and len(argv) != 3):
        print(__doc__)
        return 2
    init_db()
    try:
        if argv[1] == "add":
            name = create_staff(argv[2], ask_password())
            print(f"Saved staff account '{name}'. It can now sign in to the console.")
        elif argv[1] == "remove":
            print(f"Removed '{remove_staff(argv[2])}'.")
        else:
            accounts = list_staff()
            print("\n".join(accounts) if accounts else "No staff accounts yet. Add one with: python3 app/tools/staff.py add <username>")
    except ApiError as e:
        print("Error:", e.msg)
        return 1
    except (EOFError, KeyboardInterrupt):
        print("\nCancelled. No change was made.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
