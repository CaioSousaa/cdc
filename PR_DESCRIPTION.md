## Contexto e Problema

Este projeto é um estudo prático de Change Data Capture (CDC) em arquitetura event-driven de microsserviços: um blog com posts e comentários, cada um em um microsserviço e banco de dados independente, onde o post precisa exibir seus comentários sem que os serviços se comuniquem via chamadas HTTP diretas. Antes de começar a implementação, era preciso deixar documentado o que vai ser construído, por quê, e em que ordem — para servir de guia durante o desenvolvimento e critério de aceite ao final de cada etapa.

## O que foi feito

Adiciona a documentação de planejamento do projeto, sem alterar nenhum código de aplicação:

- Um documento de requisitos (PRD) explicando o problema que o CDC resolve, o escopo do estudo (o que entra e o que fica de fora), a arquitetura da solução (dois serviços, dois bancos, Kafka e conectores de replicação), a stack tecnológica escolhida, as decisões de arquitetura tomadas e seus motivos, os riscos conhecidos com as respectivas mitigações, e os critérios de aceite do projeto como um todo.
- Um diagrama de arquitetura do sistema (imagem).
- Seis specs de implementação, uma por fase do projeto, detalhando o que cada etapa deve entregar: infraestrutura local (bancos, Kafka, Kafka Connect), o serviço de posts, o serviço de comentários, os conectores de replicação (CDC), o endpoint que junta post com comentários replicados, e por fim observabilidade básica com o roteiro de validação ponta a ponta.

Não há mudanças de código, apenas documentação para orientar as próximas fases de implementação.
