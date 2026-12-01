SHELL := /bin/bash

.PHONY: up down build logs sh-api sh-db migrate seed fresh test web-shell

up: ## Levanta todo (build incluido)
	docker compose up --build -d
	@echo "Web:  http://localhost:5175"
	@echo "API:  http://localhost:8010/api"

down: ## Baja los contenedores
	docker compose down

build: ## Rebuild de imágenes
	docker compose build

logs: ## Logs en vivo
	docker compose logs -f

sh-api: ## Shell dentro del contenedor API
	docker compose exec api bash

sh-db: ## Consola MySQL
	docker compose exec db mysql -ucasanueve -psecret casanueve

migrate: ## Corre migraciones
	docker compose exec api php artisan migrate

seed: ## Corre seeders
	docker compose exec api php artisan db:seed

fresh: ## Reinicia la base con datos demo
	docker compose exec api php artisan migrate:fresh --seed

test: ## Corre la suite de PHPUnit
	docker compose exec api php artisan test

web-shell: ## Shell del frontend
	docker compose exec web sh
