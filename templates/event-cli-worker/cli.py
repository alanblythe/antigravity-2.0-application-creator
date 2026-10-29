import typer

app = typer.Typer(help="{{APP_NAME}} CLI and event worker")

@app.command()
def run_worker():
    """Start the {{APP_NAME}} event consumer."""
    print("Starting {{APP_NAME}} worker...")

if __name__ == "__main__":
    app()
