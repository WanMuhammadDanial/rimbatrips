"""Starts moto, the pretend AWS, with one repair.

moto runs a DynamoDB transaction without a lock: it copies the table, changes it, and puts the copy back on failure.
Two requests at the same moment can therefore undo each other's work. Real DynamoDB transactions are isolated from each
other. Without this lock the "never sells more seats" test fails now and then although the code is right.
"""
import functools
import sys
import threading

try:
    from moto.dynamodb.models import DynamoDBBackend
    from moto.server import main
except ImportError:
    sys.exit("moto is missing. Run: pip install 'moto[server]'")

lock = threading.RLock()


def one_at_a_time(method):
    @functools.wraps(method)
    def locked(*args, **kwargs):
        with lock:
            return method(*args, **kwargs)
    return locked


for name in ("transact_write_items", "put_item", "update_item", "delete_item", "get_item", "query"):
    setattr(DynamoDBBackend, name, one_at_a_time(getattr(DynamoDBBackend, name)))

if __name__ == "__main__":
    main(sys.argv[1:])
